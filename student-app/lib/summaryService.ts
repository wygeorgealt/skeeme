import { api, checkIsOffline } from '@/lib/api';
import { appStorage } from '@/lib/storage';
import { generateUUID } from '@/lib/utils';
import { streamSummaryGenerate } from '@/lib/aiStream';
import { useAuthStore } from '@/store/authStore';

export interface AiSummary {
    id: string;
    title: string;
    subtitle: string;
    conceptText: string;
    keyPoints: string[];
    mainFormula?: {
        expression: string;
        variables: { label: string; name: string; direction?: 'up' | 'down' }[];
    };
    relatedFormulas: { title: string; expression: string; icon?: string }[];
    mindmapNodes?: { title: string; desc: string; icon?: string }[];
    createdAt: number;
}

const STORAGE_KEY = 'skeeme_ai_summaries';
const DELETED_STORAGE_KEY = 'skeeme_ai_summaries_deleted_v1';

function canSyncSummaries(): boolean {
    const { token, isGuest } = useAuthStore.getState();
    return Boolean(token) && !isGuest;
}

async function readLocalSummaries(): Promise<AiSummary[]> {
    try {
        const raw = await appStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? (parsed as AiSummary[]) : [];
    } catch {
        return [];
    }
}

async function writeLocalSummaries(list: AiSummary[]): Promise<void> {
    try {
        await appStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch {}
}

async function readDeletedSummaryIds(): Promise<string[]> {
    try {
        const raw = await appStorage.getItem(DELETED_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed)
            ? parsed.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
            : [];
    } catch {
        return [];
    }
}

async function writeDeletedSummaryIds(ids: string[]): Promise<void> {
    try {
        const unique = Array.from(new Set(ids));
        if (unique.length === 0) {
            await appStorage.removeItem(DELETED_STORAGE_KEY);
        } else {
            await appStorage.setItem(DELETED_STORAGE_KEY, JSON.stringify(unique));
        }
    } catch {}
}

export async function getStoredSummaries(): Promise<AiSummary[]> {
    const [local, deletedIds] = await Promise.all([
        readLocalSummaries(),
        readDeletedSummaryIds(),
    ]);
    const deletedSet = new Set(deletedIds);
    const filteredLocal = local
        .filter((s) => s && s.id && !deletedSet.has(s.id))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    if (!canSyncSummaries() || (await checkIsOffline())) {
        return filteredLocal;
    }

    try {
        // Flush any offline deletions before reading remote so deleted items never reappear
        if (deletedIds.length > 0) {
            const remainingDeleted: string[] = [];
            for (const delId of deletedIds) {
                try {
                    await api.delete(`summaries/${encodeURIComponent(delId)}`, {
                        skipGlobalError: true,
                    } as any);
                    deletedSet.delete(delId);
                } catch {
                    remainingDeleted.push(delId);
                }
            }
            await writeDeletedSummaryIds(remainingDeleted);
        }

        const res = await api.get('summaries', { skipGlobalError: true } as any);
        const remote = Array.isArray(res.data) ? (res.data as AiSummary[]) : [];

        const remoteIds = new Set<string>();
        const byId = new Map<string, AiSummary>();
        for (const item of remote) {
            if (item && item.id && !deletedSet.has(item.id)) {
                remoteIds.add(item.id);
                byId.set(item.id, item);
            }
        }
        for (const item of filteredLocal) {
            if (item && item.id && !byId.has(item.id)) {
                byId.set(item.id, item);
                // Best-effort upload of local-only summaries created while offline
                void api.post('summaries', item, { skipGlobalError: true } as any).catch(() => {});
            }
        }

        const merged = Array.from(byId.values()).sort(
            (a, b) => (b.createdAt || 0) - (a.createdAt || 0),
        );
        await writeLocalSummaries(merged);
        return merged;
    } catch {
        return filteredLocal;
    }
}

export async function getSummaryById(id: string): Promise<AiSummary | null> {
    const cleanId = id.trim();
    if (!cleanId) return null;
    const [local, deletedIds] = await Promise.all([
        readLocalSummaries(),
        readDeletedSummaryIds(),
    ]);
    if (deletedIds.includes(cleanId)) return null;
    const match = local.find((s) => s.id === cleanId);
    if (match) return match;
    const all = await getStoredSummaries();
    return all.find((s) => s.id === cleanId) ?? null;
}

export async function saveSummary(summary: AiSummary): Promise<void> {
    const [existing, deletedIds] = await Promise.all([
        readLocalSummaries(),
        readDeletedSummaryIds(),
    ]);
    if (deletedIds.includes(summary.id)) {
        await writeDeletedSummaryIds(deletedIds.filter((id) => id !== summary.id));
    }
    const updated = [summary, ...existing.filter((s) => s.id !== summary.id)];
    await writeLocalSummaries(updated);

    if (canSyncSummaries() && !(await checkIsOffline())) {
        try {
            await api.post('summaries', summary, { skipGlobalError: true } as any);
        } catch {
            // Local save already succeeded; getStoredSummaries will push when online
        }
    }
}

export async function deleteSummary(id: string): Promise<void> {
    const [existing, deletedIds] = await Promise.all([
        readLocalSummaries(),
        readDeletedSummaryIds(),
    ]);
    const updated = existing.filter((s) => s.id !== id);
    await writeLocalSummaries(updated);
    await writeDeletedSummaryIds([...deletedIds, id]);

    if (canSyncSummaries() && !(await checkIsOffline())) {
        try {
            await api.delete(`summaries/${encodeURIComponent(id)}`, {
                skipGlobalError: true,
            } as any);
            const currentDeleted = await readDeletedSummaryIds();
            await writeDeletedSummaryIds(currentDeleted.filter((d) => d !== id));
        } catch {
            // Keep tombstone so getStoredSummaries retries DELETE and never resurrects item
        }
    }
}

export class SummaryError extends Error {
    constructor(
        public code: 'daily_limit_reached' | 'non_educational' | 'network' | 'incomplete' | 'unknown',
        message: string
    ) {
        super(message);
    }
}

/** Pull the first JSON object out of the model text (tolerates ```json fences). */
function parseSummaryJson(raw: string): any {
    const cleaned = raw.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/i, '').trim();
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) throw new SummaryError('incomplete', 'The summary came back incomplete.');
    return JSON.parse(match[0]);
}

/**
 * Generate a real, topic-specific AI summary via the Go backend
 * (POST /api/summaries/generate). There is intentionally NO canned fallback:
 * if generation fails the caller shows the error instead of fake content.
 */
export function generateAiSummary(
    topic: string,
    extractionId?: string | null,
    onStatus?: (status: string) => void,
    onDailyActivity?: (activity: unknown) => void,
    content?: string | null,
): Promise<AiSummary> {
    const cleanTopic = topic.trim();

    return new Promise<AiSummary>((resolve, reject) => {
        streamSummaryGenerate(
            {
                topic: cleanTopic,
                extraction_id: extractionId || null,
                content: content || undefined,
            },
            {
                onStatus,
                onDailyActivity,
                onComplete: async (fullText) => {
                    try {
                        const parsed = parseSummaryJson(fullText);
                        if (parsed.error === 'non_educational') {
                            return reject(new SummaryError('non_educational', 'Summaries are for academic topics only.'));
                        }
                        if (!parsed.title || !Array.isArray(parsed.keyPoints) || parsed.keyPoints.length === 0) {
                            return reject(new SummaryError('incomplete', 'The summary came back incomplete.'));
                        }
                        const result: AiSummary = {
                            id: generateUUID(),
                            title: parsed.title,
                            subtitle: parsed.subtitle || `Study Guide • ${parsed.title}`,
                            conceptText: parsed.conceptText || '',
                            keyPoints: parsed.keyPoints,
                            mainFormula: parsed.mainFormula?.expression ? parsed.mainFormula : undefined,
                            relatedFormulas: Array.isArray(parsed.relatedFormulas) ? parsed.relatedFormulas : [],
                            mindmapNodes: Array.isArray(parsed.mindmapNodes) ? parsed.mindmapNodes : [],
                            createdAt: Date.now(),
                        };
                        await saveSummary(result);
                        resolve(result);
                    } catch (e) {
                        reject(e instanceof SummaryError ? e : new SummaryError('incomplete', 'The summary came back incomplete.'));
                    }
                },
                onError: (error, isDailyLimitReached) => {
                    if (isDailyLimitReached) return reject(new SummaryError('daily_limit_reached', error));
                    if (error === 'non_educational') return reject(new SummaryError('non_educational', error));
                    if (error === 'incomplete_response') return reject(new SummaryError('incomplete', error));
                    reject(new SummaryError('network', error));
                },
            }
        );
    });
}
