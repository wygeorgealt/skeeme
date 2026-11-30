import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
    Modal,
    PanResponder,
    StyleSheet,
    TouchableOpacity,
    View,
    type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Check, Eraser, Highlighter, PenTool, RotateCcw, Trash2, X } from 'lucide-react-native';
import { useDashboardTheme, type DashboardTheme } from '@/components/dashboard/dashboardTokens';
import { Glass } from '@/components/ui/Glass';
import { Text } from '@/components/ui/Text';
import { haptics } from '@/lib/haptics';
import type { NoteSketch, SketchStroke } from '@/lib/notesService';

type DrawTool = 'pen' | 'highlighter' | 'eraser';

interface Point {
    x: number;
    y: number;
}

function buildSmoothPath(points: Point[]): string {
    if (points.length === 0) return '';
    if (points.length === 1) {
        const p = points[0];
        return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${(p.x + 0.1).toFixed(1)} ${(p.y + 0.1).toFixed(1)}`;
    }
    let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 1; i < points.length - 1; i++) {
        const midX = (points[i].x + points[i + 1].x) / 2;
        const midY = (points[i].y + points[i + 1].y) / 2;
        d += ` Q ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)}, ${midX.toFixed(1)} ${midY.toFixed(1)}`;
    }
    const last = points[points.length - 1];
    d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
    return d;
}

function hitTestStroke(stroke: SketchStroke, x: number, y: number, radius: number): boolean {
    const pts = stroke.points;
    if (!pts || pts.length === 0) return false;
    const r2 = radius * radius;
    for (let i = 0; i < pts.length; i++) {
        const dx = pts[i].x - x;
        const dy = pts[i].y - y;
        if (dx * dx + dy * dy <= r2) return true;
    }
    return false;
}

interface NoteDrawingModalProps {
    visible: boolean;
    initialSketch?: NoteSketch | null;
    onClose: () => void;
    onSave: (sketch: NoteSketch) => void;
}

export function NoteDrawingModal({
    visible,
    initialSketch,
    onClose,
    onSave,
}: NoteDrawingModalProps) {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const insets = useSafeAreaInsets();

    const colorSwatches = useMemo(
        () => [
            { id: 'ink', color: T.isDark ? '#FFFFFF' : '#101B54' },
            { id: 'blue', color: '#0755B5' },
            { id: 'yellow', color: '#FFDF00' },
            { id: 'red', color: '#EF4444' },
            { id: 'green', color: '#16A34A' },
        ],
        [T.isDark],
    );

    const [tool, setTool] = useState<DrawTool>('pen');
    const [penColor, setPenColor] = useState<string>(colorSwatches[0].color);
    const [strokes, setStrokes] = useState<SketchStroke[]>(initialSketch?.strokes ?? []);
    const [activePath, setActivePath] = useState<SketchStroke | null>(null);
    const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
        width: initialSketch?.width || 360,
        height: initialSketch?.height || 520,
    });

    // Keep live refs so PanResponder always reads latest tool & color without re-binding
    const toolRef = useRef<DrawTool>(tool);
    toolRef.current = tool;
    const colorRef = useRef<string>(penColor);
    colorRef.current = penColor;
    const activePointsRef = useRef<Point[]>([]);

    // Reset strokes whenever modal opens with a different sketch
    React.useEffect(() => {
        if (visible) {
            setStrokes(initialSketch?.strokes ?? []);
            setActivePath(null);
            setTool('pen');
            setPenColor(T.isDark ? '#FFFFFF' : '#101B54');
        }
    }, [visible, initialSketch, T.isDark]);

    const handleCanvasLayout = useCallback((e: LayoutChangeEvent) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 0 && height > 0) {
            setCanvasSize({ width: Math.round(width), height: Math.round(height) });
        }
    }, []);

    const eraseAt = useCallback((x: number, y: number) => {
        setStrokes((prev) => {
            const next = prev.filter((s) => !hitTestStroke(s, x, y, 20));
            return next.length === prev.length ? prev : next;
        });
    }, []);

    const panResponder = useMemo(
        () =>
            PanResponder.create({
                onStartShouldSetPanResponder: () => true,
                onMoveShouldSetPanResponder: () => true,
                onPanResponderGrant: (evt) => {
                    const { locationX: x, locationY: y } = evt.nativeEvent;
                    if (toolRef.current === 'eraser') {
                        eraseAt(x, y);
                        return;
                    }
                    const pts: Point[] = [{ x, y }];
                    activePointsRef.current = pts;
                    const isHighlighter = toolRef.current === 'highlighter';
                    setActivePath({
                        id: `stroke_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                        tool: isHighlighter ? 'highlighter' : 'pen',
                        color: isHighlighter ? '#FFDF00' : colorRef.current,
                        width: isHighlighter ? 18 : 3.2,
                        d: buildSmoothPath(pts),
                        points: pts,
                    });
                },
                onPanResponderMove: (evt) => {
                    const { locationX: x, locationY: y } = evt.nativeEvent;
                    if (toolRef.current === 'eraser') {
                        eraseAt(x, y);
                        return;
                    }
                    const pts = activePointsRef.current;
                    const last = pts[pts.length - 1];
                    // Skip sub-pixel noise for silky Apple Pencil & finger strokes
                    if (last && Math.hypot(x - last.x, y - last.y) < 1.8) return;
                    pts.push({ x, y });
                    const d = buildSmoothPath(pts);
                    setActivePath((prev) => (prev ? { ...prev, d } : prev));
                },
                onPanResponderRelease: () => {
                    if (toolRef.current === 'eraser') return;
                    const pts = activePointsRef.current;
                    if (pts.length > 0) {
                        const isHighlighter = toolRef.current === 'highlighter';
                        // Downsample hit-test points to keep stored sketch lightweight
                        const sampled = pts.filter((_, i) => i % 3 === 0 || i === pts.length - 1);
                        const committed: SketchStroke = {
                            id: `stroke_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                            tool: isHighlighter ? 'highlighter' : 'pen',
                            color: isHighlighter ? '#FFDF00' : colorRef.current,
                            width: isHighlighter ? 18 : 3.2,
                            d: buildSmoothPath(pts),
                            points: sampled,
                        };
                        setStrokes((prev) => [...prev, committed]);
                    }
                    activePointsRef.current = [];
                    setActivePath(null);
                },
                onPanResponderTerminate: () => {
                    activePointsRef.current = [];
                    setActivePath(null);
                },
            }),
        [eraseAt],
    );

    const handleUndo = () => {
        void haptics.selectionAsync();
        setStrokes((prev) => prev.slice(0, -1));
    };

    const handleClear = () => {
        void haptics.selectionAsync();
        setStrokes([]);
    };

    const handleDone = () => {
        void haptics.selectionAsync();
        if (strokes.length === 0) {
            onClose();
            return;
        }
        onSave({
            id: initialSketch?.id || `sketch_${Date.now()}`,
            width: canvasSize.width,
            height: canvasSize.height,
            strokes,
            updatedAt: new Date().toISOString(),
        });
    };

    return (
        <Modal
            visible={visible}
            animationType="slide"
            presentationStyle="fullScreen"
            onRequestClose={onClose}
        >
            <View style={[styles.root, { paddingTop: Math.max(insets.top, 14) }]}>
                {/* Minimal Top Bar */}
                <View style={styles.topBar}>
                    <TouchableOpacity
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel="Close drawing"
                        onPress={onClose}
                        style={styles.circleBtn}
                    >
                        <X size={19} color={T.ink} strokeWidth={2.4} />
                    </TouchableOpacity>

                    <View style={styles.topActions}>
                        <TouchableOpacity
                            activeOpacity={0.75}
                            accessibilityRole="button"
                            accessibilityLabel="Undo stroke"
                            disabled={strokes.length === 0}
                            onPress={handleUndo}
                            style={[styles.circleBtn, strokes.length === 0 && { opacity: 0.35 }]}
                        >
                            <RotateCcw size={17} color={T.ink} strokeWidth={2.3} />
                        </TouchableOpacity>
                        <TouchableOpacity
                            activeOpacity={0.75}
                            accessibilityRole="button"
                            accessibilityLabel="Clear canvas"
                            disabled={strokes.length === 0}
                            onPress={handleClear}
                            style={[styles.circleBtn, strokes.length === 0 && { opacity: 0.35 }]}
                        >
                            <Trash2 size={17} color={T.destructive} strokeWidth={2.3} />
                        </TouchableOpacity>
                        <TouchableOpacity
                            activeOpacity={0.82}
                            accessibilityRole="button"
                            accessibilityLabel="Save drawing"
                            onPress={handleDone}
                            style={styles.doneBtn}
                        >
                            <Check size={16} color={T.goldCtaText} strokeWidth={2.8} />
                            <Text style={styles.doneText}>Done</Text>
                        </TouchableOpacity>
                    </View>
                </View>

                {/* Apple Pencil / Finger Drawing Surface */}
                <View
                    style={styles.canvasWrap}
                    onLayout={handleCanvasLayout}
                    {...panResponder.panHandlers}
                >
                    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
                        {strokes.map((s) => (
                            <Path
                                key={s.id}
                                d={s.d}
                                stroke={s.color}
                                strokeWidth={s.width}
                                strokeOpacity={s.tool === 'highlighter' ? 0.42 : 1}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                fill="none"
                            />
                        ))}
                        {activePath ? (
                            <Path
                                d={activePath.d}
                                stroke={activePath.color}
                                strokeWidth={activePath.width}
                                strokeOpacity={activePath.tool === 'highlighter' ? 0.42 : 1}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                fill="none"
                            />
                        ) : null}
                    </Svg>
                </View>

                {/* Floating Bottom Tool Pill */}
                <View
                    pointerEvents="box-none"
                    style={[styles.toolBarWrap, { paddingBottom: Math.max(insets.bottom, 14) + 6 }]}
                >
                    <Glass
                        glassEffectStyle="regular"
                        interactive
                        fallbackColor={T.glassFallback}
                        style={styles.toolGlass}
                    >
                        <View style={styles.toolRow}>
                            <TouchableOpacity
                                activeOpacity={0.75}
                                accessibilityRole="button"
                                accessibilityLabel="Pen tool"
                                onPress={() => {
                                    void haptics.selectionAsync();
                                    setTool('pen');
                                }}
                                style={[styles.toolBtn, tool === 'pen' && styles.toolBtnActive]}
                            >
                                <PenTool
                                    size={18}
                                    color={tool === 'pen' ? T.primary : T.textSecondary}
                                    strokeWidth={2.3}
                                />
                            </TouchableOpacity>

                            <TouchableOpacity
                                activeOpacity={0.75}
                                accessibilityRole="button"
                                accessibilityLabel="Highlighter lightpen tool"
                                onPress={() => {
                                    void haptics.selectionAsync();
                                    setTool('highlighter');
                                }}
                                style={[
                                    styles.toolBtn,
                                    tool === 'highlighter' && styles.toolBtnActive,
                                ]}
                            >
                                <Highlighter
                                    size={18}
                                    color={tool === 'highlighter' ? '#CA8A04' : T.textSecondary}
                                    strokeWidth={2.3}
                                />
                            </TouchableOpacity>

                            <TouchableOpacity
                                activeOpacity={0.75}
                                accessibilityRole="button"
                                accessibilityLabel="Eraser tool"
                                onPress={() => {
                                    void haptics.selectionAsync();
                                    setTool('eraser');
                                }}
                                style={[styles.toolBtn, tool === 'eraser' && styles.toolBtnActive]}
                            >
                                <Eraser
                                    size={18}
                                    color={tool === 'eraser' ? T.destructive : T.textSecondary}
                                    strokeWidth={2.3}
                                />
                            </TouchableOpacity>

                            <View style={styles.toolDivider} />

                            {colorSwatches.map((swatch) => {
                                const selected = tool === 'pen' && penColor === swatch.color;
                                return (
                                    <TouchableOpacity
                                        key={swatch.id}
                                        activeOpacity={0.8}
                                        accessibilityRole="button"
                                        accessibilityLabel={`${swatch.id} ink`}
                                        onPress={() => {
                                            void haptics.selectionAsync();
                                            setPenColor(swatch.color);
                                            setTool('pen');
                                        }}
                                        style={[
                                            styles.swatchOuter,
                                            selected && styles.swatchOuterSelected,
                                        ]}
                                    >
                                        <View
                                            style={[
                                                styles.swatchDot,
                                                { backgroundColor: swatch.color },
                                            ]}
                                        />
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    </Glass>
                </View>
            </View>
        </Modal>
    );
}

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
        root: {
            flex: 1,
            backgroundColor: T.surface,
        },
        topBar: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 18,
            paddingBottom: 12,
        },
        topActions: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
        },
        circleBtn: {
            width: 38,
            height: 38,
            borderRadius: 19,
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
        },
        doneBtn: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            height: 38,
            paddingHorizontal: 16,
            borderRadius: 19,
            backgroundColor: '#FFD500',
            borderWidth: 1.5,
            borderColor: T.primarySolid,
        },
        doneText: {
            fontFamily: 'Allo-Bold',
            fontSize: 14,
            color: T.goldCtaText,
        },
        canvasWrap: {
            flex: 1,
            marginHorizontal: 14,
            marginBottom: 12,
            borderRadius: 24,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            overflow: 'hidden',
        },
        toolBarWrap: {
            alignItems: 'center',
            paddingTop: 4,
        },
        toolGlass: {
            borderRadius: 999,
            borderCurve: 'continuous',
            overflow: 'hidden',
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: T.glassBorder,
        },
        toolRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 10,
            height: 50,
        },
        toolBtn: {
            width: 36,
            height: 36,
            borderRadius: 18,
            alignItems: 'center',
            justifyContent: 'center',
        },
        toolBtnActive: {
            backgroundColor: T.primarySoft,
        },
        toolDivider: {
            width: StyleSheet.hairlineWidth,
            height: 22,
            backgroundColor: T.border,
            marginHorizontal: 4,
        },
        swatchOuter: {
            width: 28,
            height: 28,
            borderRadius: 14,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 2,
            borderColor: 'transparent',
        },
        swatchOuterSelected: {
            borderColor: T.primary,
        },
        swatchDot: {
            width: 18,
            height: 18,
            borderRadius: 9,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: 'rgba(128,128,128,0.35)',
        },
    });
