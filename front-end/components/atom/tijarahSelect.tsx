"use client";

import React, { useMemo, useRef, useState } from "react";
import { Select, SelectProps, ListBox, ListBoxItem, ListBoxItemProps } from "@heroui/react";
import { Search } from "lucide-react";
import clsx from "clsx";

const tijarahSelectVariants = {
  primary:
    "border-border-subtle bg-surface text-text-primary focus-within:!border-primary-sage focus-within:ring-1 focus-within:ring-primary-sage shadow-2xs",
  secondary:
    "border-border-subtle bg-canvas text-text-primary hover:bg-surface focus-within:!bg-surface focus-within:!border-primary-sage",
  error:
    "border-status-danger bg-[var(--badge-danger-bg)] text-status-danger focus-within:!border-status-danger focus-within:ring-1 focus-within:ring-status-danger",
} as const satisfies Record<string, string>;

export type TijarahSelectVariant = keyof typeof tijarahSelectVariants;

export interface TijarahSelectProps<T extends object = object>
  extends Omit<SelectProps<T>, "variant"> {
  tijarahVariant?: TijarahSelectVariant;
  heroVariant?: SelectProps<T>["variant"];
  searchable?: boolean;
  searchPlaceholder?: string;
}

export type ITijarahSelectProps<T extends object = object> = TijarahSelectProps<T>;

function extractNodeText(node: React.ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractNodeText).join(" ");
  if (React.isValidElement(node)) {
    const props = node.props as any;
    return [props?.textValue, extractNodeText(props?.children)].filter(Boolean).join(" ");
  }
  return "";
}

const TijarahSelectRoot = <T extends object = object>({
  tijarahVariant = "primary",
  heroVariant = "primary",
  searchable = true,
  searchPlaceholder = "Cari opsi...",
  className,
  children,
  onOpenChange,
  ...props
}: TijarahSelectProps<T>) => {
  const selectedPreset = tijarahSelectVariants[tijarahVariant];
  const triggerRef = useRef<HTMLDivElement | null>(null);
  const [triggerWidth, setTriggerWidth] = useState<number | undefined>(undefined);
  const [searchQuery, setSearchQuery] = useState("");

  const isRenderFn = typeof children === "function";
  const childArray = useMemo(
    () => (isRenderFn ? [] : React.Children.toArray(children as React.ReactNode)),
    [children, isRenderFn]
  );

  const filteredChildren = useMemo(() => {
    if (isRenderFn) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!searchable || !q) return childArray;
    return childArray.filter((child) => {
      if (!React.isValidElement(child)) return true;
      const childProps = child.props as any;
      const label = [
        childProps?.id,
        childProps?.textValue,
        extractNodeText(childProps?.children),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return label.includes(q);
    });
  }, [childArray, searchQuery, searchable, isRenderFn]);

  const handleOpenChange = (open: boolean) => {
    if (open && triggerRef.current) {
      setTriggerWidth(triggerRef.current.getBoundingClientRect().width);
    }
    if (!open) {
      setSearchQuery("");
    }
    onOpenChange?.(open);
  };

  return (
    <div ref={triggerRef} className="w-full">
      <Select
        {...props}
        variant={heroVariant}
        onOpenChange={handleOpenChange}
        className={clsx(
          "w-full transition-colors duration-150 rounded-lg text-xs sm:text-sm border border-border-subtle",
          selectedPreset,
          className
        )}
      >
        <Select.Trigger className="w-full flex items-center justify-between px-3 py-1.5 h-9 text-xs sm:text-sm font-medium outline-none cursor-pointer bg-transparent border-none text-text-primary">
          <Select.Value className="text-left truncate flex-1" />
          <Select.Indicator className="shrink-0 text-text-muted ml-2" />
        </Select.Trigger>
        <Select.Popover
          style={triggerWidth ? { width: `${triggerWidth}px`, minWidth: `${triggerWidth}px`, zIndex: 9999 } : { zIndex: 9999 }}
          className="w-[var(--trigger-width)] min-w-[var(--trigger-width)] bg-surface border border-border-subtle shadow-2xl rounded-xl p-1.5 z-[9999] outline-none"
        >
          {searchable && childArray.length > 0 && (
            <div className="px-1 pb-1.5 mb-1 border-b border-border-subtle">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  placeholder={searchPlaceholder}
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-border-subtle bg-canvas text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-primary-sage"
                />
              </div>
            </div>
          )}
          <ListBox className="outline-none max-h-60 overflow-y-auto w-full">
            {isRenderFn ? (
              (children as any)
            ) : filteredChildren.length > 0 ? (
              (filteredChildren as any)
            ) : (
              <ListBoxItem
                id="__no_match__"
                isDisabled
                textValue="Tidak ada hasil"
                className="px-2.5 py-2 text-xs text-text-muted text-center"
              >
                Tidak ada opsi yang cocok.
              </ListBoxItem>
            )}
          </ListBox>
        </Select.Popover>
      </Select>
    </div>
  );
};

export const TijarahSelectItem: React.FC<ListBoxItemProps & { id?: React.Key }> = ({
  className,
  children,
  id,
  ...props
}) => (
  <ListBoxItem
    id={id ?? (props as any).textValue}
    className={clsx(
      "w-full px-2.5 py-1.5 text-xs sm:text-sm rounded-lg cursor-pointer text-text-primary hover:bg-canvas focus:bg-canvas data-[selected=true]:bg-primary-sage/12 data-[selected=true]:text-primary-sage data-[selected=true]:font-semibold transition-colors outline-none",
      className
    )}
    {...props}
  >
    {children}
  </ListBoxItem>
);

export const TijarahSelect = Object.assign(TijarahSelectRoot, {
  Item: TijarahSelectItem,
});
