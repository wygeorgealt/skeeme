import { Platform } from 'react-native';
import { Asset } from 'expo-asset';
import type { Delivery, DeliveryInput } from '@masko/player-react-native';
import rawBundledDelivery from '@/components/studyGlowDelivery.json';

export interface StudyGlowRuntimeGraph {
    initialNode?: string;
    nodes?: { id: string; name: string }[];
    edges?: {
        id?: string;
        name?: string;
        source: string;
        target: string;
        conditions?: { input: string; value: boolean | number; op: string }[];
    }[];
    inputs?: { name: string; type: string }[];
}

/**
 * Bundled iOS HEVC-with-alpha clips for all 9 edges of the Study Glow state machine:
 * Idle, Reading, Idle -> Reading, Encourages, Idle -> Encourages,
 * Encourages -> Idle, Celebrates, Encourages -> Celebrates, Celebrates -> Encourages.
 */
const BUNDLED_IOS_EDGE_ASSETS: Record<string, Asset> = {
    '5839d724-f8ab-47cc-8b6e-0d7fdd7281a1': Asset.fromModule(
        require('../assets/mascot/study-glow/5839d724-f8ab-47cc-8b6e-0d7fdd7281a1-ios.mov'),
    ),
    'aeb14f73-38b9-4d2c-93b4-0ab021274dc4': Asset.fromModule(
        require('../assets/mascot/study-glow/aeb14f73-38b9-4d2c-93b4-0ab021274dc4-ios.mov'),
    ),
    'f8ca81b1-68b3-40af-a133-5dfdf2a1e348': Asset.fromModule(
        require('../assets/mascot/study-glow/f8ca81b1-68b3-40af-a133-5dfdf2a1e348-ios.mov'),
    ),
    'aae7c2d7-ce62-4f69-b607-74adc3caa711': Asset.fromModule(
        require('../assets/mascot/study-glow/aae7c2d7-ce62-4f69-b607-74adc3caa711-ios.mov'),
    ),
    '1a5eb2e4-7aa5-4ab4-9f08-400813f926ea': Asset.fromModule(
        require('../assets/mascot/study-glow/1a5eb2e4-7aa5-4ab4-9f08-400813f926ea-ios.mov'),
    ),
    'bd130473-0eb7-434d-ae6b-f40708562418': Asset.fromModule(
        require('../assets/mascot/study-glow/bd130473-0eb7-434d-ae6b-f40708562418-ios.mov'),
    ),
    'c79cb06c-053d-4d43-949a-47d87dabbea4': Asset.fromModule(
        require('../assets/mascot/study-glow/c79cb06c-053d-4d43-949a-47d87dabbea4-ios.mov'),
    ),
    'b3b7cf9b-ce36-4928-b507-9bc838dfa120': Asset.fromModule(
        require('../assets/mascot/study-glow/b3b7cf9b-ce36-4928-b507-9bc838dfa120-ios.mov'),
    ),
    '703e8d1f-97b3-4dd3-93b7-4a64420cb596': Asset.fromModule(
        require('../assets/mascot/study-glow/703e8d1f-97b3-4dd3-93b7-4a64420cb596-ios.mov'),
    ),
};

const STUDY_GLOW_URL = process.env.EXPO_PUBLIC_MASKO_STUDY_GLOW_URL;

/** Refetch signed remote links this long before they expire (Android fallback). */
const LINK_REFRESH_MARGIN_MS = 15 * 60 * 1000;
const DEFAULT_LINK_LIFETIME_MS = 60 * 60 * 1000;

interface CachedDelivery {
    delivery: DeliveryInput;
    expiresAt: number;
    isLocalBundled: boolean;
}

let deliveryPromise: Promise<CachedDelivery> | null = null;
let cachedDelivery: CachedDelivery | null = null;

function isStudyGlowRuntimeGraph(value: unknown): value is StudyGlowRuntimeGraph {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as StudyGlowRuntimeGraph;
    return Array.isArray(candidate.nodes) && Array.isArray(candidate.edges) && Array.isArray(candidate.inputs);
}

function deliveryObject(input: DeliveryInput): Delivery | undefined {
    if (typeof input === 'string') return undefined;
    const response = input as { data?: { delivery?: Delivery }; delivery?: Delivery };
    return response.data?.delivery ?? response.delivery ?? (input as Delivery);
}

/**
 * Keeps the `Celebrates` pose looping continuously for 3/3 Full Daily Glow
 * instead of auto-exiting back to `Encourages` after `node::loopCount >= 1`.
 */
function patchCelebratesLoop(delivery: DeliveryInput): DeliveryInput {
    const target = deliveryObject(delivery) as
        | (Delivery & { runtimeGraph?: StudyGlowRuntimeGraph })
        | undefined;
    const graph = target?.runtimeGraph;
    if (!graph?.nodes || !graph?.edges) return delivery;

    const celebratesId = graph.nodes.find(
        (node) => node.name.toLowerCase() === 'celebrates',
    )?.id;
    if (!celebratesId) return delivery;

    for (const edge of graph.edges) {
        if (edge.source !== celebratesId || edge.target === celebratesId) continue;
        const exitsOnLoop = edge.conditions?.some(
            (condition) => condition.input === 'node::loopCount',
        );
        if (exitsOnLoop) {
            edge.conditions = [
                {
                    op: '==',
                    input: 'behavior::celebrate',
                    value: false,
                },
            ];
        }
    }

    return delivery;
}

/**
 * Resolves all 9 bundled iOS Study Glow `.mov` clips to local `file://` URIs
 * and injects them into the bundled `studyGlowDelivery.json` runtimeGraph.
 * Because every edge points to a local file on disk, MaskoPlayer never makes
 * a network request and never hits a clip timeout, while all state machine
 * triggers (`idle`, `read`, `encourage`, `celebrate`) run natively.
 */
async function buildBundledIosDelivery(): Promise<CachedDelivery> {
    const entries = await Promise.all(
        Object.entries(BUNDLED_IOS_EDGE_ASSETS).map(async ([edgeId, asset]) => {
            const downloaded = await asset.downloadAsync();
            const localUri = downloaded.localUri ?? asset.localUri;
            if (!localUri) {
                throw new Error(`Bundled Study Glow clip ${edgeId} has no localUri.`);
            }
            return [edgeId, localUri] as const;
        }),
    );

    const uriByEdgeId = Object.fromEntries(entries);
    const localDelivery = JSON.parse(JSON.stringify(rawBundledDelivery)) as Delivery & {
        runtimeGraph: {
            edges: Array<{ id: string; videos?: { hevc?: string } }>;
        };
    };

    for (const edge of localDelivery.runtimeGraph.edges) {
        const localUri = uriByEdgeId[edge.id];
        if (localUri) {
            edge.videos = { hevc: localUri };
        }
    }

    return {
        delivery: patchCelebratesLoop(localDelivery),
        expiresAt: Number.POSITIVE_INFINITY,
        isLocalBundled: true,
    };
}

function linkExpiry(input: DeliveryInput): number {
    const delivery = deliveryObject(input) as
        | (Delivery & { deliveryAccess?: { signedUrlExpiresAt?: string } })
        | undefined;
    const stated = Date.parse(delivery?.deliveryAccess?.signedUrlExpiresAt ?? '');
    let earliest = Number.isFinite(stated) ? stated : Infinity;

    const text = typeof input === 'string' ? input : JSON.stringify(input);
    for (const match of text.matchAll(/[?&]Expires=(\d{9,11})/g)) {
        earliest = Math.min(earliest, Number(match[1]) * 1000);
    }

    return Number.isFinite(earliest) ? earliest : Date.now() + DEFAULT_LINK_LIFETIME_MS;
}

function isFresh(entry: CachedDelivery | null): entry is CachedDelivery {
    if (!entry) return false;
    if (entry.isLocalBundled) return true;
    return entry.expiresAt - LINK_REFRESH_MARGIN_MS > Date.now();
}

async function requestRemoteStudyGlowDelivery(): Promise<CachedDelivery> {
    if (!STUDY_GLOW_URL) {
        return Promise.reject(new Error('EXPO_PUBLIC_MASKO_STUDY_GLOW_URL is not configured.'));
    }

    const query = Platform.OS === 'ios' ? 'target=apple&formats=hevc' : 'target=android';
    const separator = STUDY_GLOW_URL.includes('?') ? '&' : '?';
    const response = await fetch(`${STUDY_GLOW_URL}${separator}${query}`);
    if (!response.ok) throw new Error(`Masko delivery request failed (${response.status}).`);
    const delivery = patchCelebratesLoop((await response.json()) as DeliveryInput);
    return { delivery, expiresAt: linkExpiry(delivery), isLocalBundled: false };
}

/**
 * Loads the Study Glow delivery for `MaskoView`.
 * On iOS, uses the 9 bundled `.mov` clips directly from the app bundle (`file://`),
 * eliminating network fetches, signed-URL expiry, and clip timeouts.
 */
export function loadStudyGlowDelivery(refresh = false): Promise<DeliveryInput> {
    if (!refresh && isFresh(cachedDelivery)) return Promise.resolve(cachedDelivery.delivery);
    if (!refresh && deliveryPromise) return deliveryPromise.then((entry) => entry.delivery);

    const request = (
        Platform.OS === 'ios'
            ? buildBundledIosDelivery().catch(() => requestRemoteStudyGlowDelivery())
            : requestRemoteStudyGlowDelivery()
    )
        .then((entry) => {
            cachedDelivery = entry;
            return entry;
        })
        .finally(() => {
            if (deliveryPromise === request) deliveryPromise = null;
        });

    deliveryPromise = request;
    return request.then((entry) => entry.delivery);
}

/** Whether the active Study Glow delivery is backed by local bundled files (`file://`). */
export function isStudyGlowBundledLocally(): boolean {
    return cachedDelivery?.isLocalBundled === true;
}

/** Milliseconds until remote cached links should be refreshed, or null for bundled local files. */
export function studyGlowRefreshDelayMs(): number | null {
    if (!cachedDelivery || cachedDelivery.isLocalBundled) return null;
    return Math.max(0, cachedDelivery.expiresAt - LINK_REFRESH_MARGIN_MS - Date.now());
}

/** Synchronous access to the bundled Study Glow runtime graph for state controls. */
export function getBundledStudyGlowRuntimeGraph(): StudyGlowRuntimeGraph {
    return rawBundledDelivery.runtimeGraph as StudyGlowRuntimeGraph;
}

/** Loads the Study Glow runtime graph for `skeemyController` state transitions. */
export function loadStudyGlowRuntimeGraph(): Promise<StudyGlowRuntimeGraph> {
    const bundledGraph = rawBundledDelivery.runtimeGraph;
    if (isStudyGlowRuntimeGraph(bundledGraph)) {
        return Promise.resolve(bundledGraph);
    }

    return loadStudyGlowDelivery().then((input) => {
        const graph = deliveryObject(input)?.runtimeGraph;
        if (!isStudyGlowRuntimeGraph(graph)) {
            throw new Error('Masko delivery did not include a supported runtime graph.');
        }
        return graph;
    });
}

/** Warms the bundled Study Glow clips at app start so Skeemy is ready on frame 0. */
export function prefetchStudyGlow() {
    loadStudyGlowDelivery().catch(() => undefined);
}
