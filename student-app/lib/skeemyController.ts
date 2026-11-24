import type { MaskoHandle } from '@masko/player-react-native';
import type { StudyGlowRuntimeGraph } from './studyGlowRuntime';

export type SkeemyMode = 'idle' | 'reading' | 'encourages' | 'celebrates';

let player: MaskoHandle | null = null;
let graph: StudyGlowRuntimeGraph | null = null;
let desiredMode: SkeemyMode = 'idle';
let celebrationPending = false;
let currentPoseName: string | null = null;

function nodeId(name: string) {
    return graph?.nodes?.find((node) => node.name.toLowerCase() === name.toLowerCase())?.id;
}

function transitionInput(from: string, to: string) {
    const source = nodeId(from);
    const target = nodeId(to);
    if (!source || !target) return undefined;

    const edge = graph?.edges?.find((candidate) =>
        candidate.source === source && candidate.target === target && candidate.conditions?.length,
    );
    const inputName = edge?.conditions?.find((condition) => condition.op === '==')?.input;
    const input = graph?.inputs?.find((candidate) => candidate.name === inputName);
    return input?.type === 'boolean' ? input.name : undefined;
}

function inputValue(name: string, value: boolean) {
    if (!player || !graph?.inputs?.some((input) => input.name === name && input.type === 'boolean')) return;
    player.set(name, value);
}

function applyMode(mode: SkeemyMode) {
    if (!player || !graph) return;
    const idleId = nodeId('Idle');
    if (!idleId) return;

    if (mode === 'idle') {
        celebrationPending = false;
        // MaskoView autoPlay starts directly in the released graph's initial
        // Idle node, whose self-edge loops continuously. Do not reset the
        // native player when graph metadata arrives: that can interrupt the
        // first loop before the URL-backed clip is ready.
        if (currentPoseName && currentPoseName !== 'idle') {
            player.reset();
            player.play();
        }
        return;
    }

    if (mode === 'reading') {
        const focusInput = transitionInput('Idle', 'Reading');
        if (!focusInput) return;
        celebrationPending = false;
        player.reset();
        player.play();
        inputValue(focusInput, true);
        return;
    }

    const encourageInput = transitionInput('Idle', 'Encourages');
    const celebrateInput = transitionInput('Encourages', 'Celebrates');
    if (!encourageInput) return;

    if (mode === 'celebrates') {
        if (currentPoseName === 'celebrates') {
            celebrationPending = false;
            inputValue(encourageInput, true);
            if (celebrateInput) inputValue(celebrateInput, true);
            return;
        }
        if (currentPoseName === 'encourages' && celebrateInput) {
            celebrationPending = false;
            inputValue(encourageInput, true);
            inputValue(celebrateInput, true);
            return;
        }
        const celebratesId = nodeId('Celebrates');
        celebrationPending = false;
        inputValue(encourageInput, true);
        if (celebrateInput) inputValue(celebrateInput, true);
        player.play();
        if (celebratesId) {
            player.preview.showPose(celebratesId);
            currentPoseName = 'celebrates';
            return;
        }
    }

    if (mode === 'encourages' && currentPoseName === 'encourages') {
        celebrationPending = false;
        if (celebrateInput) inputValue(celebrateInput, false);
        return;
    }

    player.reset();
    player.play();
    inputValue(encourageInput, true);
    celebrationPending = mode === 'celebrates';
    if (mode === 'celebrates') {
        if (!celebrateInput) {
            celebrationPending = false;
            desiredMode = 'encourages';
            return;
        }
    }
}

export function configureSkeemyGraph(nextGraph: StudyGlowRuntimeGraph | null) {
    graph = nextGraph;
    applyMode(desiredMode);
}

export function attachSkeemyPlayer(nextPlayer: MaskoHandle | null) {
    player = nextPlayer;
    if (!nextPlayer) currentPoseName = null;
    applyMode(desiredMode);
}

export function reportSkeemyPose(poseId: string) {
    if (!graph || !player) return;
    const poseName = graph.nodes?.find((node) => node.id === poseId)?.name?.toLowerCase();
    if (poseName) currentPoseName = poseName;
    if (poseName === 'encourages' && (celebrationPending || desiredMode === 'celebrates')) {
        const celebrateInput = transitionInput('Encourages', 'Celebrates');
        if (!celebrateInput) {
            celebrationPending = false;
            return;
        }
        celebrationPending = false;
        inputValue(celebrateInput, true);
    } else if (poseName === 'celebrates' && desiredMode !== 'celebrates') {
        const celebrateInput = transitionInput('Encourages', 'Celebrates');
        if (celebrateInput) inputValue(celebrateInput, false);
    }
}

export function getSkeemyMode() {
    return desiredMode;
}

export function setSkeemyMode(mode: SkeemyMode) {
    if (desiredMode === mode) return;
    desiredMode = mode;
    applyMode(mode);
}

/** Application-level controls. UI features should call these instead of the player ref. */
export const skeemy = {
    idle: () => setSkeemyMode('idle'),
    read: () => setSkeemyMode('reading'),
    encourage: () => setSkeemyMode('encourages'),
    celebrate: () => setSkeemyMode('celebrates'),
};
