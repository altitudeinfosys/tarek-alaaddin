'use client'

interface CategoryFilterProps {
  currentCategory: string
  onCategoryChange: (category: string) => void
}

const categories = [
  { id: 'all', name: 'All Posts', icon: '📚' },
  { id: 'productivity', name: 'Productivity', icon: '✅' },
  { id: 'ai', name: 'AI', icon: '🤖' },
  { id: 'development', name: 'Development', icon: '💻' },
]

export default function CategoryFilter({ currentCategory, onCategoryChange }: CategoryFilterProps) {
  return (
    <div className="flex flex-wrap gap-x-4 sm:gap-x-6">
      {categories.map((category) => (
        <button
          key={category.id}
          type="button"
          onClick={() => onCategoryChange(category.id)}
          aria-pressed={currentCategory === category.id}
          className={`min-h-11 text-sm font-medium transition-colors ${
            currentCategory === category.id
              ? 'text-accent underline underline-offset-[6px]'
              : 'text-copy hover:text-accent'
          }`}
        >
          {category.name}
        </button>
      ))}
    </div>
  )
}
