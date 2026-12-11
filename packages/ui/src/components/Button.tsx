import type { ButtonHTMLAttributes, ReactNode } from 'react';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'ghost' | 'signal';
  pressed?: boolean;
  children?: ReactNode;
}

export function Button({ variant = 'default', pressed, className, type = 'button', children, ...rest }: ButtonProps) {
  const classes = ['pk-btn', `pk-btn--${variant}`, pressed ? 'pk-btn--pressed' : null, className]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type={type}
      className={classes}
      aria-pressed={pressed === undefined ? undefined : pressed}
      {...rest}
    >
      <span className="pk-btn__label">{children}</span>
    </button>
  );
}
