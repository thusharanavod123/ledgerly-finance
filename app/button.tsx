import { cva } from "class-variance-authority";
import type { ComponentProps } from "react";
// Adapted shadcn/ui Button with native button semantics.
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "bg-emerald-900 text-white hover:bg-emerald-800",
        outline: "border border-stone-300 bg-white hover:bg-stone-50",
      },
    },
    defaultVariants: { variant: "default" },
  },
);
export function Button({
  variant,
  ...props
}: ComponentProps<"button"> & { variant?: "outline" | "default" }) {
  return <button className={buttonVariants({ variant })} {...props} />;
}
