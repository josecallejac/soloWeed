"use client";

type ConfirmActionButtonProps = {
  children: React.ReactNode;
  className: string;
  confirmMessage: string;
};

export function ConfirmActionButton({ children, className, confirmMessage }: ConfirmActionButtonProps) {
  return (
    <button
      className={className}
      onClick={(event) => {
        if (!window.confirm(confirmMessage)) {
          event.preventDefault();
        }
      }}
      type="submit"
    >
      {children}
    </button>
  );
}
