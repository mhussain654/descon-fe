import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Text } from './Text';
import { Button, type ButtonVariant } from './Button';
import { colors, fontWeights, radii, spacing, zIndex } from './tokens';
import { getFontFamily, scriptLanguage, type FontWeightToken } from './fonts';
import { themedStyles } from './theme';
import { physicalTextAlign } from '../lib/layoutDirection';

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  confirmVariant?: ButtonVariant;
  isConfirming?: boolean;
  /** Extra content between the description and the actions -- e.g. an inline error notice surfacing why a prior confirm attempt failed (the dialog stays open on failure, so that error must render somewhere inside it). */
  children?: ReactNode;
}

/** Each text takes the font and side of the script it is written in, so Urdu is set in Nastaliq in either app language. */
function wording(text: string, weight: FontWeightToken) {
  const language = scriptLanguage(text);
  return {
    fontFamily: getFontFamily(language, weight),
    textAlign: physicalTextAlign(language === 'ur' ? 'right' : 'left'),
  };
}

/** Composed confirmation dialog for destructive/consequential actions, backed by RN's built-in Modal. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  confirmVariant = 'primary',
  isConfirming = false,
  children,
}: ConfirmDialogProps) {
  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      onRequestClose={() => onOpenChange(false)}
      accessibilityViewIsModal
    >
      <Pressable
        style={styles.overlay}
        onPress={() => onOpenChange(false)}
        accessibilityRole="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      <View style={styles.centerer} pointerEvents="box-none">
        <View style={styles.content} accessibilityViewIsModal accessibilityRole="alert">
          {/* Long wording or large phone text scrolls, keeping the actions on screen. */}
          <ScrollView style={styles.wording} contentContainerStyle={styles.wordingContent}>
            <Text style={[styles.title, wording(title, 'semibold')]}>{title}</Text>
            {description ? <Text style={[styles.description, wording(description, 'regular')]}>{description}</Text> : null}
          </ScrollView>
          {children}
          <View style={styles.actions}>
            <Button variant="outline" onPress={() => onOpenChange(false)} disabled={isConfirming} language={scriptLanguage(cancelLabel)}>
              {cancelLabel}
            </Button>
            <Button variant={confirmVariant} onPress={onConfirm} loading={isConfirming} language={scriptLanguage(confirmLabel)}>
              {confirmLabel}
            </Button>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = themedStyles(() => ({
  overlay: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.surface.overlay,
    zIndex: zIndex.overlay,
  },
  centerer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing[6], zIndex: zIndex.modal },
  content: {
    width: '100%',
    maxHeight: '100%',
    maxWidth: 420,
    borderRadius: radii.xl,
    backgroundColor: colors.surface.raised,
    padding: spacing[6],
    gap: spacing[4],
  },
  wording: { flexGrow: 0, flexShrink: 1 },
  wordingContent: { gap: spacing[4] },
  title: { fontSize: 18, fontWeight: fontWeights.semibold, color: colors.text.primary },
  description: { fontSize: 14, color: colors.text.secondary },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing[2] },
}));
