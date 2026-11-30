import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { appStorage } from '@/lib/storage';
import { api } from '@/lib/api';
import { posthog } from '@/lib/posthog';
import { useAuthStore } from '@/store/authStore';

export const FREE_NOTE_MAX_DOCS = 1;
export const AUTOSAVE_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

const NOTES_STORAGE_KEY = 'skeeme_study_notes_v1';
const NOTES_DELETED_STORAGE_KEY = 'skeeme_study_notes_deleted_v1';
const MAX_CLOUD_SYNC_NOTES = 50;

export interface NoteImage {
    id: string;
    uri: string;
    width?: number;
    height?: number;
    /** 0-based paragraph index after which this image renders inline (0 = top of note). */
    afterParagraph?: number;
}

export interface NoteDocument {
    id: string;
    name: string;
    uri: string;
    mimeType?: string;
    size?: number;
    extractionId?: string;
}

export interface SketchStroke {
    id: string;
    tool: 'pen' | 'highlighter';
    color: string;
    width: number;
    /** SVG path string built with smooth quadratic Bezier curves */
    d: string;
    /** Sampled points used for object-eraser hit testing */
    points?: { x: number; y: number }[];
}

export interface NoteSketch {
    id: string;
    width: number;
    height: number;
    strokes: SketchStroke[];
    updatedAt: string;
}

export interface StudyNote {
    id: string;
    title: string;
    body: string;
    images: NoteImage[];
    documents: NoteDocument[];
    sketches?: NoteSketch[];
    createdAt: string;
    updatedAt: string;
}

export function countWords(text: string): number {
    const trimmed = text.trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).filter(Boolean).length;
}

export function clampToWordLimit(text: string, maxWords: number): string {
    if (countWords(text) <= maxWords) return text;
    let count = 0;
    let endIdx = text.length;
    const regex = /\S+/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
        count += 1;
        if (count === maxWords) {
            endIdx = match.index + match[0].length;
            break;
        }
    }
    return text.slice(0, endIdx);
}

export function createNoteId(): string {
    return `note_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function parseUserAiPreferences(): Record<string, any> {
    const raw = useAuthStore.getState().user?.ai_preferences;
    if (!raw) return {};
    if (typeof raw === 'string') {
        try {
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch {
            return {};
        }
    }
    return typeof raw === 'object' ? (raw as Record<string, any>) : {};
}

function sanitizeNote(candidate: any): StudyNote | null {
    if (!candidate || typeof candidate !== 'object' || typeof candidate.id !== 'string') {
        return null;
    }
    return {
        id: candidate.id,
        title: typeof candidate.title === 'string' ? candidate.title : '',
        body: typeof candidate.body === 'string' ? candidate.body : '',
        images: Array.isArray(candidate.images) ? candidate.images : [],
        documents: Array.isArray(candidate.documents) ? candidate.documents : [],
        sketches: Array.isArray(candidate.sketches) ? candidate.sketches : [],
        createdAt:
            typeof candidate.createdAt === 'string'
                ? candidate.createdAt
                : new Date().toISOString(),
        updatedAt:
            typeof candidate.updatedAt === 'string'
                ? candidate.updatedAt
                : new Date().toISOString(),
    };
}

async function getLocalDeletedIds(): Promise<string[]> {
    try {
        const raw = await appStorage.getItem(NOTES_DELETED_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed)
            ? parsed.filter((id): id is string => typeof id === 'string')
            : [];
    } catch {
        return [];
    }
}

async function syncNotesToCloud(
    notes: StudyNote[],
    deletedIds: string[],
): Promise<void> {
    const { token, user, updateUser } = useAuthStore.getState();
    if (!token || !user) return;

    const cloudNotes = notes.slice(0, MAX_CLOUD_SYNC_NOTES);
    const cloudDeletedIds = deletedIds.slice(0, 100);
    const currentPrefs = parseUserAiPreferences();
    const nextPrefs = {
        ...currentPrefs,
        study_notes: cloudNotes,
        study_notes_deleted_ids: cloudDeletedIds,
    };

    try {
        await updateUser({ ai_preferences: nextPrefs as any });
        await api.post(
            'preferences',
            {
                ai_preferences: {
                    study_notes: cloudNotes,
                    study_notes_deleted_ids: cloudDeletedIds,
                },
            },
            { skipGlobalError: true } as any,
        );
    } catch {
        // Keep local notes intact when offline; next save/read will sync
    }
}

export async function getStoredNotes(): Promise<StudyNote[]> {
    try {
        const raw = await appStorage.getItem(NOTES_STORAGE_KEY);
        const localParsed = raw ? JSON.parse(raw) : [];
        const localNotes: StudyNote[] = Array.isArray(localParsed)
            ? (localParsed.map(sanitizeNote).filter(Boolean) as StudyNote[])
            : [];

        const prefs = parseUserAiPreferences();
        const remoteNotes: StudyNote[] = Array.isArray(prefs.study_notes)
            ? (prefs.study_notes.map(sanitizeNote).filter(Boolean) as StudyNote[])
            : [];
        const localDeleted = await getLocalDeletedIds();
        const remoteDeleted: string[] = Array.isArray(prefs.study_notes_deleted_ids)
            ? prefs.study_notes_deleted_ids.filter(
                  (id: unknown): id is string => typeof id === 'string',
              )
            : [];
        const deletedSet = new Set<string>([...localDeleted, ...remoteDeleted]);

        const mergedById = new Map<string, StudyNote>();
        for (const note of [...remoteNotes, ...localNotes]) {
            if (deletedSet.has(note.id)) continue;
            const existing = mergedById.get(note.id);
            if (!existing) {
                mergedById.set(note.id, note);
            } else {
                const existingTime = new Date(existing.updatedAt).getTime() || 0;
                const incomingTime = new Date(note.updatedAt).getTime() || 0;
                if (incomingTime >= existingTime) {
                    mergedById.set(note.id, note);
                }
            }
        }

        const merged = Array.from(mergedById.values()).sort(
            (a, b) =>
                new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
        );

        const localIdsSig = localNotes.map((n) => `${n.id}:${n.updatedAt}`).join('|');
        const mergedIdsSig = merged.map((n) => `${n.id}:${n.updatedAt}`).join('|');
        const remoteIdsSig = remoteNotes
            .filter((n) => !deletedSet.has(n.id))
            .sort(
                (a, b) =>
                    new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
            )
            .map((n) => `${n.id}:${n.updatedAt}`)
            .join('|');

        if (mergedIdsSig !== localIdsSig) {
            await appStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(merged));
        }
        if (merged.length > 0 && mergedIdsSig !== remoteIdsSig) {
            void syncNotesToCloud(merged, Array.from(deletedSet));
        }

        return merged;
    } catch {
        return [];
    }
}

export async function getNoteById(id: string): Promise<StudyNote | null> {
    const notes = await getStoredNotes();
    return notes.find((n) => n.id === id) ?? null;
}

export async function saveNote(note: StudyNote): Promise<StudyNote> {
    const [notes, deletedIds] = await Promise.all([
        getStoredNotes(),
        getLocalDeletedIds(),
    ]);
    const now = new Date().toISOString();
    const updatedNote: StudyNote = {
        ...note,
        updatedAt: now,
        createdAt: note.createdAt || now,
    };
    const isNew = !notes.some((n) => n.id === note.id);
    const next = [updatedNote, ...notes.filter((n) => n.id !== note.id)];
    const nextDeleted = deletedIds.filter((id) => id !== note.id);
    await Promise.all([
        appStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(next)),
        appStorage.setItem(NOTES_DELETED_STORAGE_KEY, JSON.stringify(nextDeleted)),
    ]);
    posthog.capture('note_saved', {
        is_new: isNew,
        word_count: countWords(updatedNote.body),
    });
    void syncNotesToCloud(next, nextDeleted);
    return updatedNote;
}

export async function deleteNote(id: string): Promise<void> {
    const [notes, deletedIds] = await Promise.all([
        getStoredNotes(),
        getLocalDeletedIds(),
    ]);
    const next = notes.filter((n) => n.id !== id);
    const nextDeleted = Array.from(new Set([id, ...deletedIds])).slice(0, 100);
    await Promise.all([
        appStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(next)),
        appStorage.setItem(NOTES_DELETED_STORAGE_KEY, JSON.stringify(nextDeleted)),
    ]);
    void syncNotesToCloud(next, nextDeleted);
}

export async function persistAttachmentLocally(
    sourceUri: string,
    filename: string,
): Promise<string> {
    if (Platform.OS === 'web' || !FileSystem.documentDirectory) {
        return sourceUri;
    }
    try {
        const dir = `${FileSystem.documentDirectory}note_attachments/`;
        const dirInfo = await FileSystem.getInfoAsync(dir);
        if (!dirInfo.exists) {
            await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
        }
        const safeName = `${Date.now()}_${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const dest = `${dir}${safeName}`;
        await FileSystem.copyAsync({ from: sourceUri, to: dest });
        return dest;
    } catch {
        return sourceUri;
    }
}

export async function extractDocumentTextForNote(doc: {
    uri: string;
    name: string;
    mimeType?: string;
}): Promise<{ text: string; extractionId?: string }> {
    const lowerName = (doc.name || '').toLowerCase();
    const isPlainText =
        lowerName.endsWith('.txt') ||
        lowerName.endsWith('.md') ||
        doc.mimeType === 'text/plain' ||
        doc.mimeType === 'text/markdown';

    // Try reading plain-text files directly on-device first (instant + offline)
    if (isPlainText && Platform.OS !== 'web') {
        try {
            const localText = await FileSystem.readAsStringAsync(doc.uri);
            if (localText && localText.trim().length > 0) {
                return { text: localText.trim() };
            }
        } catch {
            // Fall through to backend extraction
        }
    }

    const fd = new FormData();
    fd.append('file', {
        uri: doc.uri,
        name: doc.name || 'document',
        type: doc.mimeType || 'application/octet-stream',
    } as any);
    fd.append('include_text', 'true');

    const res = await api.post('files/extract', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 60000,
        skipGlobalError: true,
    } as any);

    const extractedText = (res.data?.extracted_text || '').trim();
    const extractionId = res.data?.extraction_id || undefined;
    if (!extractedText) {
        throw new Error('Could not extract readable text from this document.');
    }
    return { text: extractedText, extractionId };
}

export function formatRelativeNoteDate(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const diffMs = Date.now() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
