import type { ButtonHTMLAttributes } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost";
};

export function Button({ variant = "secondary", className, type = "button", ...props }: ButtonProps) {
  const variantClass =
    variant === "primary" ? "button--primary" : variant === "ghost" ? "button--ghost" : "";
  const classes = ["button", variantClass, className ?? ""].filter(Boolean).join(" ");
  return <button type={type} className={classes} {...props} />;
}
