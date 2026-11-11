/**
 * UI Componenten - Shared Primitives
 * Alle componenten hier worden automatisch geregistreerd als custom elements.
 */

export { KcIcon } from './KcIcon.ts';
export { KcSpinner } from './KcSpinner.ts';
export { KcPill } from './KcPill.ts';
export { KcButton } from './KcButton.ts';
export { KcInput } from './KcInput.ts';
export { KcSelect } from './KcSelect.ts';
export { KcTextarea } from './KcTextarea.ts';
export { KcToastProvider } from './KcToastProvider.ts';
export { KcToastContainer } from './KcToastContainer.ts';
export { KcModal } from './KcModal.ts';
export { KcConfirm } from './KcConfirm.ts';
export { ToastController } from './toast-context.ts';
export { provideToast, useToast } from './toast-context.ts';
export type { ToastType, ToastOptions, ToastItem } from './toast-context.ts';

// Type exports
export type { PillVariant, PillSize, KcPillProps } from './KcPill.ts';
export type { ButtonVariant, ButtonSize, KcButtonProps } from './KcButton.ts';
export type { InputType, KcInputProps } from './KcInput.ts';
export type { SelectOption, KcSelectProps } from './KcSelect.ts';
export type { KcTextareaProps } from './KcTextarea.ts';