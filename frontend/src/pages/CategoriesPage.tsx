import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Search, Sparkles } from "lucide-react";
import { getCategoriesApi } from "../services/api";

interface CategoryItem {
  id: string;
  name: string;
  slug: string;
  image?: string | null;
  description?: string | null;
}

const CATEGORY_GRADIENTS = [
  "from-rose-700 to-[#4A2925]",
  "from-[#6E493F] to-[#4A2925]",
  "from-amber-700 to-orange-900",
  "from-emerald-800 to-teal-950",
  "from-purple-800 to-indigo-950",
  "from-stone-700 to-stone-900",
];

export default function CategoriesPage() {
  const navigate = useNavigate();
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchCategories = async () => {
      try {
        const res = await getCategoriesApi();
        if (res.success && Array.isArray(res.categories)) {
          setCategories(res.categories);
        }
      } catch (err) {
        console.error("Failed to fetch categories:", err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchCategories();
  }, []);

  const filteredCategories = categories.filter((cat) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      cat.name.toLowerCase().includes(q) ||
      (cat.description && cat.description.toLowerCase().includes(q))
    );
  });

  return (
    <div className="min-h-screen bg-[#F7F2EA] py-12 px-4 sm:px-8 lg:px-16">
      <div className="max-w-7xl mx-auto space-y-10">
        {/* Header */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center space-x-2 px-3.5 py-1 rounded-full bg-[#EDE5D5] text-[#4A2925] text-xs font-semibold tracking-widest uppercase">
            <Sparkles className="w-3.5 h-3.5 text-[#6E493F]" />
            <span>All Collections</span>
          </div>
          <h1 className="font-serif text-3xl sm:text-5xl text-[#4A2925] tracking-tight">
            Explore Categories
          </h1>
          <p className="text-xs sm:text-sm text-[#8C7A6B] max-w-lg mx-auto font-medium">
            Browse all women&apos;s ethnic, western, and fusion wear collections
            curated for every occasion.
          </p>

          {/* Search Input */}
          <div className="max-w-md mx-auto pt-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#8C7A6B] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filter categories (e.g. Sarees, Kurtas, Denim)..."
                className="w-full pl-10 pr-4 py-2.5 rounded-full bg-white border border-[#EDE5D5] text-sm text-[#4A2925] placeholder-[#8C7A6B] focus:outline-none focus:border-[#4A2925] transition-colors"
              />
            </div>
          </div>
        </div>

        {/* Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <div
                key={n}
                className="h-64 rounded-2xl bg-[#EDE5D5]/60 animate-pulse"
              />
            ))}
          </div>
        ) : filteredCategories.length === 0 ? (
          <div className="text-center py-16 text-[#8C7A6B]">
            <p className="text-sm">
              No categories found matching &ldquo;{searchTerm}&rdquo;.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {filteredCategories.map((cat, idx) => {
              const gradient =
                CATEGORY_GRADIENTS[idx % CATEGORY_GRADIENTS.length];
              return (
                <div
                  key={cat.id}
                  onClick={() => navigate(`/category/${cat.slug}`)}
                  className="group relative cursor-pointer overflow-hidden rounded-2xl bg-[#EDE5D5] h-64 shadow-sm hover:shadow-xl transition-all duration-300"
                >
                  {cat.image ? (
                    <img
                      src={cat.image}
                      alt={cat.name}
                      className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                    />
                  ) : (
                    <div
                      className={`w-full h-full bg-gradient-to-br ${gradient} transition-transform duration-500 ease-out group-hover:scale-105`}
                    />
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />

                  <div className="absolute bottom-0 left-0 right-0 p-5 flex items-end justify-between text-white">
                    <div className="space-y-1 pr-3">
                      <h2 className="font-serif text-xl font-semibold tracking-wide">
                        {cat.name}
                      </h2>
                      {cat.description && (
                        <p className="text-xs text-gray-200 line-clamp-2 font-light">
                          {cat.description}
                        </p>
                      )}
                    </div>
                    <div className="w-9 h-9 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center group-hover:bg-white group-hover:text-[#4A2925] transition-all duration-300 shrink-0">
                      <ArrowRight className="w-4 h-4" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
