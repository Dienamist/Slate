import { Icon } from './Icon';

export interface ToastProps {
  message: string;
  actionLabel?: string;
  onAction?(): void;
  onClose(): void;
}

export function Toast({ message, actionLabel, onAction, onClose }: ToastProps) {
  return (
    <div className="pk-toast" role="status" aria-live="polite">
      <span className="pk-toast__msg">{message}</span>
      {actionLabel ? (
        <button type="button" className="pk-toast__action" onClick={onAction}>
          {actionLabel}
        </button>
      ) : null}
      <button type="button" className="pk-toast__close" aria-label="Close notification" onClick={onClose}>
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
