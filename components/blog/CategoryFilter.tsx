'use client'

interface CategoryFilterProps {
  currentCategory: string
  onCategoryChange: (category: string) => void
  counts?: Record<string, number>
  label?: string
}

const categories = [
  { id: 'all', name: 'All' },
  { id: 'ai', name: 'AI' },
  { id: 'productivity', name: 'Productivity' },
  { id: 'development', name: 'Development' },
]

export default function CategoryFilter({
  currentCategory,
  onCategoryChange,
  counts,
  label = 'Filter posts by topic',
}: CategoryFilterProps) {
  return (
    <div className="filters" role="group" aria-label={label}>
      {categories.map((category) => (
        <button
          key={category.id}
          type="button"
          className="f-btn"
          onClick={() => onCategoryChange(category.id)}
          aria-pressed={currentCategory === category.id}
        >
          {category.name}
          {counts && <span>{counts[category.id] ?? 0}</span>}
        </button>
      ))}
    </div>
  )
}
