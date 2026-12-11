'use client';
import React from 'react';
import { createButton } from '@gluestack-ui/core/button/creator';
import {
  tva,
  withStyleContext,
  useStyleContext,
  type VariantProps,
} from '@gluestack-ui/utils/nativewind-utils';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { UIIcon } from '@gluestack-ui/core/icon/creator';
const SCOPE = 'BUTTON';
const Root = withStyleContext(Pressable, SCOPE);
const UIButton = createButton({
  Root: Root,
  Text,
  Group: View,
  Spinner: ActivityIndicator,
  Icon: UIIcon,
});
// Uposhom uses MaterialCommunityIcons (src/components/Icon), not gluestack's SVG icons, so the
// cssInterop(UIIcon) mapping from the template is left out.
/*
 * Uposhom variants (design.md button-primary / button-with-icon): full capsules, never shorter than
 * 56dp, label-lg in Hind Siliguri SemiBold. A disabled button stays readable (solid grey, dark
 * text), never a faded colour. The spring press lives in src/components/Button.
 */
const buttonStyle = tva({
  base: 'rounded-full flex-row items-center justify-center gap-2 min-h-[56px] min-w-[56px] px-5 py-2.5 data-[active=true]:opacity-90 data-[focus-visible=true]:web:outline-none data-[focus-visible=true]:web:ring-2 data-[focus-visible=true]:web:ring-ring',
  variants: {
    variant: {
      primary: 'bg-primary',
      outline: 'bg-surface border-[1.5px] border-primary',
      tonal: 'bg-tintMint border-[1.5px] border-outlineVariant',
      danger: 'bg-emergency',
      success: 'bg-taken',
      ghost: 'bg-transparent data-[active=true]:bg-tintMint',
      light: 'bg-surface',
      disabled: 'bg-surfaceContainerHighest border-[1.5px] border-outlineVariant',
    },
    size: {
      md: '',
      lg: 'min-h-[60px] px-6',
      xl: 'min-h-[72px] px-6',
    },
  },
});
const buttonTextStyle = tva({
  base: 'web:select-none font-bn-semibold text-center text-[14px] leading-[20px] shrink',
  parentVariants: {
    variant: {
      primary: 'text-onPrimary',
      outline: 'text-primary',
      tonal: 'text-onTintMint',
      danger: 'text-onEmergency',
      success: 'text-onTaken',
      ghost: 'text-primary',
      light: 'text-primary',
      disabled: 'text-onSurfaceVariant',
    },
    size: {
      md: '',
      lg: 'text-[15px] leading-[22px]',
      xl: 'text-[17px] leading-[26px]',
    },
  },
});

const buttonSpinnerStyle = tva({
  base: '',
  parentVariants: {
    size: {
      md: 'h-5 w-5',
      lg: 'h-6 w-6',
      xl: 'h-6 w-6',
    },
  },
});

const buttonIconStyle = tva({
  base: 'fill-none pointer-events-none shrink-0',
  parentVariants: {
    variant: {
      primary: 'text-onPrimary',
      outline: 'text-primary',
      tonal: 'text-onTintMint',
      danger: 'text-onEmergency',
      success: 'text-onTaken',
      ghost: 'text-primary',
      light: 'text-primary',
      disabled: 'text-onSurfaceVariant',
    },
    size: {
      md: 'h-[22px] w-[22px]',
      lg: 'h-6 w-6',
      xl: 'h-6 w-6',
    },
  },
});
const buttonGroupStyle = tva({
  base: '',
  variants: {
    space: {
      xs: 'gap-1',
      sm: 'gap-2',
      md: 'gap-3',
      lg: 'gap-4',
      xl: 'gap-5',
      '2xl': 'gap-6',
      '3xl': 'gap-7',
      '4xl': 'gap-8',
    },
    isAttached: {
      true: 'gap-0',
    },
    flexDirection: {
      row: 'flex-row',
      column: 'flex-col',
      'row-reverse': 'flex-row-reverse',
      'column-reverse': 'flex-col-reverse',
    },
  },
});
type IButtonProps = Omit<React.ComponentPropsWithoutRef<typeof UIButton>, 'context'> &
  VariantProps<typeof buttonStyle> & { className?: string };
const Button = React.forwardRef<React.ElementRef<typeof UIButton>, IButtonProps>(
  ({ className, variant = 'primary', size = 'md', ...props }, ref) => {
    return (
      <UIButton
        ref={ref}
        {...props}
        className={buttonStyle({ variant, size, class: className })}
        context={{ variant, size }}
      />
    );
  },
);
type IButtonTextProps = React.ComponentPropsWithoutRef<typeof UIButton.Text> &
  VariantProps<typeof buttonTextStyle> & { className?: string };
const ButtonText = React.forwardRef<React.ElementRef<typeof UIButton.Text>, IButtonTextProps>(
  ({ className, size, ...props }, ref) => {
    const { size: parentSize, variant: parentVariant } = useStyleContext(SCOPE);
    return (
      <UIButton.Text
        ref={ref}
        {...props}
        className={buttonTextStyle({
          parentVariants: {
            size: parentSize,
            variant: parentVariant,
          },
          size,
          class: className,
        })}
      />
    );
  },
);
const ButtonSpinner = React.forwardRef<
  React.ElementRef<typeof UIButton.Spinner>,
  React.ComponentPropsWithoutRef<typeof UIButton.Spinner>
>(({ className, ...props }, ref) => {
  const { size: parentSize } = useStyleContext(SCOPE);
  return (
    <UIButton.Spinner
      ref={ref}
      {...props}
      className={buttonSpinnerStyle({ parentVariants: { size: parentSize }, class: className })}
    />
  );
});
type IButtonIcon = React.ComponentPropsWithoutRef<typeof UIButton.Icon> &
  VariantProps<typeof buttonIconStyle> & {
    className?: string | undefined;
    as?: React.ElementType;
    height?: number;
    width?: number;
  };
const ButtonIcon = React.forwardRef<React.ElementRef<typeof UIButton.Icon>, IButtonIcon>(
  ({ className, size, ...props }, ref) => {
    const { size: parentSize, variant: parentVariant } = useStyleContext(SCOPE);
    if (typeof size === 'number') {
      return (
        <UIButton.Icon
          ref={ref}
          {...props}
          className={buttonIconStyle({ class: className })}
          size={size}
        />
      );
    } else if ((props.height !== undefined || props.width !== undefined) && size === undefined) {
      return (
        <UIButton.Icon ref={ref} {...props} className={buttonIconStyle({ class: className })} />
      );
    }
    return (
      <UIButton.Icon
        {...props}
        className={buttonIconStyle({
          parentVariants: {
            size: parentSize,
            variant: parentVariant,
          },
          size,
          class: className,
        })}
        ref={ref}
      />
    );
  },
);
type IButtonGroupProps = React.ComponentPropsWithoutRef<typeof UIButton.Group> &
  VariantProps<typeof buttonGroupStyle>;
const ButtonGroup = React.forwardRef<React.ElementRef<typeof UIButton.Group>, IButtonGroupProps>(
  ({ className, space = 'md', isAttached = false, flexDirection = 'column', ...props }, ref) => {
    return (
      <UIButton.Group
        className={buttonGroupStyle({
          class: className,
          space,
          isAttached,
          flexDirection,
        })}
        {...props}
        ref={ref}
      />
    );
  },
);
Button.displayName = 'Button';
ButtonText.displayName = 'ButtonText';
ButtonSpinner.displayName = 'ButtonSpinner';
ButtonIcon.displayName = 'ButtonIcon';
ButtonGroup.displayName = 'ButtonGroup';
export { Button, ButtonText, ButtonSpinner, ButtonIcon, ButtonGroup };
