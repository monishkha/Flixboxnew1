import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { CatalogItem } from '../types/catalog';
import { MovieCard } from './MovieCard';

interface ExploreAllModalProps {
  open: boolean;
  title: string;
  items: CatalogItem[];
  platformId: string;
  accentColor: string;
  onClose: () => void;
  onSelectItem: (item: CatalogItem) => void;
}

export const ExploreAllModal: React.FC<ExploreAllModalProps> = ({
  open,
  title,
  items,
  platformId,
  accentColor,
  onClose,
  onSelectItem,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 bg-[#07060F] flex flex-col">
      <header className="h-14 px-4 sm:px-6 bg-[#10121C] border-b border-white/10 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="p-2 -ml-2 rounded-full hover:bg-white/10 text-white cursor-pointer"
            title="Back"
          >
            <ArrowLeft size={20} />
          </button>
          <h2 className="text-white font-extrabold text-base sm:text-lg truncate">
            {title}
          </h2>
          <span
            style={{ color: accentColor }}
            className="text-xs font-bold shrink-0"
          >
            {items.length} titles
          </span>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
        <div className="max-w-7xl mx-auto grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5">
          {items.map((item, idx) => (
            <MovieCard
              key={`${item.type}-${item.id}-${idx}`}
              item={item}
              platformId={platformId}
              fullWidth
              onTap={onSelectItem}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
