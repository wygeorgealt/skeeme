import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { appStorage } from '@/lib/storage';
import { api } from '@/lib/api';

export const FREE_NOTE_WORD_LIMIT = 500;
export const FREE_NOTE_MAX_DOCS = 1;
export const AUTOSAVE_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

const NOTES_STORAGE_KEY = 'skeeme_study_notes_v1';

export interface NoteImage {
    id: string;
    uri: string;
    width?: number;
    height?: number;
}

export interface NoteDocument {
    id: string;
    name: string;
    uri: string;
    mimeType?: string;
    size?: number;
    extractionId?: string;
}

export interface StudyNote {
    id: string;
    title: string;
    body: string;
    images: NoteImage[];
    documents: NoteDocument[];
    createdAt: string;
    updatedAt: string;
}

export function countWords(text: string): number {
    const trimmed = text.trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).filter(Boolean).length;
}

export function clampToWordLimit(text: string, maxWords: number): string {
    const trimmed = text.trim();
    if (!trimmed) return text;
    const words = trimmed.split(/\s+/);
    if (words.length <= maxWords) return text;
    return words.slice(0, maxWords).join(' ');
}

export function createNoteId(): string {
    return `note_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function getStoredNotes(): Promise<StudyNote[]> {
    try {
        const raw = await appStorage.getItem(NOTES_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.sort(
            (a: StudyNote, b: StudyNote) =>
                new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
        );
    } catch {
        return [];
    }
}

export async function getNoteById(id: string): Promise<StudyNote | null> {
    const notes = await getStoredNotes();
    return notes.find((n) => n.id === id) ?? null;
}

export async function saveNote(note: StudyNote): Promise<StudyNote> {
    const notes = await getStoredNotes();
    const now = new Date().toISOString();
    const updatedNote: StudyNote = {
        ...note,
        updatedAt: now,
        createdAt: note.createdAt || now,
    };
    const next = [updatedNote, ...notes.filter((n) => n.id !== note.id)];
    await appStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(next));
    return updatedNote;
}

export async function deleteNote(id: string): Promise<void> {
    const notes = await getStoredNotes();
    const next = notes.filter((n) => n.id !== id);
    await appStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(next));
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
