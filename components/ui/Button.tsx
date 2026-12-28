import { ButtonHTMLAttributes, ReactNode } from 'react'
import Link from 'next/link'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline'
  size?: 'sm' | 'md' | 'lg'
  children: ReactNode
  fullWidth?: boolean
  href?: string
}

export default function Button({
  variant = 'primary',
  size = 'md',
  children,
  fullWidth = false,
  className = '',
  href,
  type = 'button',
  ...props
}: ButtonProps) {
  const variantStyles = {
    primary: 'btn btn-hot',
    secondary: 'btn',
    outline: 'btn',
  }

  const widthStyles = fullWidth ? 'btn-wide' : ''
  const combinedStyles = `${variantStyles[variant]} ${size === 'sm' ? 'btn-sm' : ''} ${widthStyles} ${className}`

  // If href is provided, render as Link (internal) or anchor (external)
  if (href) {
    const isExternal = href.startsWith('http://') || href.startsWith('https://')

    // Extract safe props for anchor elements (exclude button-specific props)
    const {
      disabled,
      form,
      formAction,
      formEncType,
      formMethod,
      formNoValidate,
      formTarget,
      value,
      ...anchorProps
    } = props

    const disabledProps = disabled ? { 'aria-disabled': true as const, tabIndex: -1 } : {}

    if (isExternal) {
      return (
        <a
          href={href}
          className={combinedStyles}
          target="_blank"
          rel="noopener noreferrer"
          {...disabledProps}
          {...(anchorProps as React.AnchorHTMLAttributes<HTMLAnchorElement>)}
        >
          {children}
        </a>
      )
    }

    return (
      <Link
        href={href}
        className={combinedStyles}
        {...disabledProps}
        {...(anchorProps as React.AnchorHTMLAttributes<HTMLAnchorElement>)}
      >
        {children}
      </Link>
    )
  }

  // Otherwise render as button
  return (
    <button
      type={type}
      className={combinedStyles}
      {...props}
    >
      {children}
    </button>
  )
}
