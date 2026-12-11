'use client';
import React from 'react';
import { createInput } from '@gluestack-ui/core/input/creator';
import { View, Pressable, TextInput } from 'react-native';
import { tva } from '@gluestack-ui/utils/nativewind-utils';
import { withStyleContext } from '@gluestack-ui/utils/nativewind-utils';
import type { VariantProps } from '@gluestack-ui/utils/nativewind-utils';
import { UIIcon } from '@gluestack-ui/core/icon/creator';

const SCOPE = 'INPUT';

const UIInput = createInput({
  Root: withStyleContext(View, SCOPE),
  Icon: UIIcon,
  Slot: Pressable,
  Input: TextInput,
});

// Uposhom uses MaterialCommunityIcons (src/components/Icon), not gluestack's SVG icons, so the
// cssInterop(UIIcon) mapping from the template is left out.

/*
 * Uposhom: 56dp tall, white, a 1.5dp outline that turns into a 2dp green ring while typing and a red
 * one on error (design.md section 4). Search boxes use the pill shape.
 */
const inputStyle = tva({
  base: 'min-h-[56px] w-full flex-row items-center bg-surface border border-surfaceContainerHighest overflow-hidden gap-1 data-[focus=true]:border-[1.5px] data-[focus=true]:border-primary data-[invalid=true]:border-[1.5px] data-[invalid=true]:border-destructive data-[disabled=true]:bg-surfaceContainer',
  variants: {
    shape: {
      rounded: 'rounded-[14px]',
      pill: 'rounded-[14px] pl-4',
    },
    multiline: {
      true: 'items-start min-h-[112px]',
      false: '',
    },
  },
  defaultVariants: { shape: 'rounded', multiline: false },
});

const inputIconStyle = tva({
  base: 'justify-center items-center text-muted-foreground fill-none h-4 w-4',
});

const inputSlotStyle = tva({
  base: 'justify-center items-center web:disabled:cursor-not-allowed',
});

const inputFieldStyle = tva({
  base: 'flex-1 font-bn text-onSurface px-3.5 py-2.5 web:outline-none web:cursor-text',
});

type IInputProps = React.ComponentProps<typeof UIInput> &
  VariantProps<typeof inputStyle> & { className?: string };
const Input = React.forwardRef<React.ComponentRef<typeof UIInput>, IInputProps>(function Input(
  { className, shape, multiline, ...props },
  ref,
) {
  // The variants must reach tva (the upstream template only passed className).
  return (
    <UIInput
      ref={ref}
      {...props}
      className={inputStyle({ shape, multiline, class: className })}
      context={{}}
    />
  );
});

type IInputIconProps = React.ComponentProps<typeof UIInput.Icon> &
  VariantProps<typeof inputIconStyle> & {
    className?: string;
    height?: number;
    width?: number;
  };

const InputIcon = React.forwardRef<React.ComponentRef<typeof UIInput.Icon>, IInputIconProps>(
  function InputIcon({ className, ...props }, ref) {
    return <UIInput.Icon ref={ref} {...props} className={inputIconStyle({ class: className })} />;
  },
);

type IInputSlotProps = React.ComponentProps<typeof UIInput.Slot> &
  VariantProps<typeof inputSlotStyle> & { className?: string };

const InputSlot = React.forwardRef<React.ComponentRef<typeof UIInput.Slot>, IInputSlotProps>(
  function InputSlot({ className, ...props }, ref) {
    return (
      <UIInput.Slot
        ref={ref}
        {...props}
        className={inputSlotStyle({
          class: className,
        })}
      />
    );
  },
);

type IInputFieldProps = React.ComponentProps<typeof UIInput.Input> &
  VariantProps<typeof inputFieldStyle> & { className?: string };

const InputField = React.forwardRef<React.ComponentRef<typeof UIInput.Input>, IInputFieldProps>(
  function InputField({ className, ...props }, ref) {
    return (
      <UIInput.Input
        ref={ref}
        {...props}
        className={inputFieldStyle({
          class: className,
        })}
      />
    );
  },
);

Input.displayName = 'Input';
InputIcon.displayName = 'InputIcon';
InputSlot.displayName = 'InputSlot';
InputField.displayName = 'InputField';

export { Input, InputField, InputIcon, InputSlot };
