'use client'

interface SearchInputProps {
  value: string
  onChange: (value: string) => void
  onFocus?: () => void
  isLoading?: boolean
  placeholder?: string
  label?: string
}

export default function SearchInput({
  value,
  onChange,
  onFocus,
  isLoading = false,
  placeholder = 'Search posts…',
  label = 'Search posts',
}: SearchInputProps) {
  return (
    <div className="search">
      <input
        type="search"
        placeholder={placeholder}
        aria-label={label}
        aria-busy={isLoading && value ? true : undefined}
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={onFocus}
        className="field"
      />
    </div>
  )
}
