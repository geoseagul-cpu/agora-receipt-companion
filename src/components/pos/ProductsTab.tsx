import React, { useState, useMemo, useRef } from 'react';
import { Product } from '../types';
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  Upload,
  Download,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  Package,
  Barcode,
  ScanLine
} from 'lucide-react';
import { parseScannerJson } from '../utils/scannerParser';

interface ProductsTabProps {
  products: Product[];
  onAddProduct: (product: Omit<Product, 'id'>) => void;
  onUpdateProduct: (product: Product) => void;
  onDeleteProduct: (id: string) => void;
  onBulkUpdateStock?: (updates: { code: string; quantity: number }[], mode: 'add' | 'set') => void;
}

export const ProductsTab: React.FC<ProductsTabProps> = ({
  products,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onBulkUpdateStock
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [showLowStockOnly, setShowLowStockOnly] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formData, setFormData] = useState({
    code: '',
    barcode: '',
    name: '',
    category: '',
    unit: 'ΤΕΜ',
    price: 0,
    costPrice: 0,
    vatRate: 24,
    stock: 0,
    minStock: 0
  });

  // Scanner JSON Import State
  const scannerInputRef = useRef<HTMLInputElement>(null);
  const [scannerStatus, setScannerStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const categories = useMemo(() => {
    const cats = new Set(products.map(p => p.category).filter(Boolean));
    return ['all', ...Array.from(cats)];
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter(p => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q));

      const matchesCategory = selectedCategory === 'all' || p.category === selectedCategory;
      const matchesLowStock = !showLowStockOnly || p.stock <= (p.minStock || 0);

      return matchesSearch && matchesCategory && matchesLowStock;
    });
  }, [products, searchQuery, selectedCategory, showLowStockOnly]);

  const handleOpenAdd = () => {
    setEditingProduct(null);
    setFormData({
      code: '',
      barcode: '',
      name: '',
      category: 'Γενικά',
      unit: 'ΤΕΜ',
      price: 0,
      costPrice: 0,
      vatRate: 24,
      stock: 0,
      minStock: 5
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (product: Product) => {
    setEditingProduct(product);
    setFormData({
      code: product.code,
      barcode: product.barcode || '',
      name: product.name,
      category: product.category || 'Γενικά',
      unit: product.unit || 'ΤΕΜ',
      price: product.price,
      costPrice: product.costPrice || 0,
      vatRate: product.vatRate || 24,
      stock: product.stock,
      minStock: product.minStock || 0
    });
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.code.trim() || !formData.name.trim()) return;

    if (editingProduct) {
      onUpdateProduct({
        ...editingProduct,
        ...formData
      });
    } else {
      onAddProduct(formData);
    }
    setIsModalOpen(false);
  };

  const handleScannerFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string;
        const parsed = parseScannerJson(content);

        if (!parsed || parsed.type !== 'inventory') {
          setScannerStatus({
            type: 'error',
            message: 'Μη έγκυρο αρχείο απογραφής. Επιλέξτε αρχείο JSON τύπου "inventory".'
          });
          return;
        }

        let updatedCount = 0;
        let notFoundCodes: string[] = [];
        const updates: { code: string; quantity: number }[] = [];

        parsed.items.forEach(item => {
          const matched = products.find(
            p =>
              p.code.toLowerCase() === item.code.toLowerCase() ||
              (p.barcode && p.barcode.toLowerCase() === item.code.toLowerCase())
          );

          if (matched) {
            updatedCount++;
            updates.push({ code: matched.code, quantity: item.quantity });
            if (!onBulkUpdateStock) {
              onUpdateProduct({
                ...matched,
                stock: item.quantity
              });
            }
          } else {
            notFoundCodes.push(item.code);
          }
        });

        if (onBulkUpdateStock && updates.length > 0) {
          onBulkUpdateStock(updates, 'set');
        }

        const missingMsg =
          notFoundCodes.length > 0
            ? ` (Δεν βρέθηκαν ${notFoundCodes.length} κωδικοί: ${notFoundCodes.slice(0, 3).join(', ')}${notFoundCodes.length > 3 ? '...' : ''})`
            : '';

        setScannerStatus({
          type: 'success',
          message: `Ενημερώθηκε το απόθεμα σε ${updatedCount} είδη από απογραφή Scanner.${missingMsg}`
        });
      } catch (err) {
        setScannerStatus({
          type: 'error',
          message: 'Σφάλμα κατά την ανάγνωση του αρχείου JSON από το Scanner.'
        });
      } finally {
        if (scannerInputRef.current) {
          scannerInputRef.current.value = '';
        }
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-4">
      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <Package className="w-5 h-5 text-blue-600" />
            Διαχείριση Ειδών & Αποθήκης
          </h2>
          <p className="text-xs text-slate-500">
            Σύνολο: {products.length} είδη | Εμφανίζονται: {filteredProducts.length}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={scannerInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleScannerFileUpload}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => scannerInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 rounded-lg text-sm font-medium transition-colors"
            title="Εισαγωγή αρχείου JSON απογραφής από Mobile Scanner"
          >
            <ScanLine className="w-4 h-4" />
            <span>Απογραφή Scanner</span>
          </button>

          <button
            type="button"
            onClick={handleOpenAdd}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Νέο Είδος</span>
          </button>
        </div>
      </div>

      {/* Scanner Status Banner */}
      {scannerStatus && (
        <div
          className={`p-3 rounded-xl border flex items-center justify-between text-sm ${
            scannerStatus.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {scannerStatus.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{scannerStatus.message}</span>
          </div>
          <button
            onClick={() => setScannerStatus(null)}
            className="text-xs font-semibold underline ml-4"
          >
            Κλείσιμο
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Αναζήτηση κωδικού, barcode ή περιγραφής..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'all' ? 'Όλες οι κατηγορίες' : cat}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={showLowStockOnly}
            onChange={(e) => setShowLowStockOnly(e.target.checked)}
            className="rounded text-blue-600 focus:ring-blue-500"
          />
          <span>Μόνο χαμηλό απόθεμα</span>
        </label>
      </div>

      {/* Products Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                <th className="py-3 px-4">Κωδικός / Barcode</th>
                <th className="py-3 px-4">Περιγραφή</th>
                <th className="py-3 px-4">Κατηγορία</th>
                <th className="py-3 px-4 text-right">Τιμή Πώλ.</th>
                <th className="py-3 px-4 text-right">Απόθεμα</th>
                <th className="py-3 px-4 text-right">Ενέργειες</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Δεν βρέθηκαν προϊόντα με αυτά τα κριτήρια.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((product) => {
                  const isLow = product.stock <= (product.minStock || 0);
                  return (
                    <tr key={product.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-slate-800">{product.code}</div>
                        {product.barcode && (
                          <div className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
                            <Barcode className="w-3 h-3" />
                            {product.barcode}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-800">{product.name}</td>
                      <td className="py-3 px-4">
                        <span className="inline-flex px-2 py-0.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-md">
                          {product.category || 'Γενικά'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-slate-800">
                        {product.price.toFixed(2)} €
                      </td>
                      <td className="py-3 px-4 text-right">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            isLow
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {product.stock} {product.unit || 'ΤΕΜ'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => handleOpenEdit(product)}
                            className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                            title="Επεξεργασία"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => onDeleteProduct(product.id)}
                            className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Διαγραφή"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-800">
                {editingProduct ? 'Επεξεργασία Είδους' : 'Προσθήκη Νέου Είδους'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-sm font-semibold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Κωδικός Είδους *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Barcode (EAN)
                  </label>
                  <input
                    type="text"
                    value={formData.barcode}
                    onChange={(e) => setFormData({ ...formData, barcode: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Περιγραφή Είδους *
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Κατηγορία
                  </label>
                  <input
                    type="text"
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Μονάδα Μέτρησης
                  </label>
                  <input
                    type="text"
                    value={formData.unit}
                    onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Τιμή Πώλησης (€)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={formData.price}
                    onChange={(e) =>
                      setFormData({ ...formData, price: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Απόθεμα
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={formData.stock}
                    onChange={(e) =>
                      setFormData({ ...formData, stock: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Ελάχιστο Όριο
                  </label>
                  <input
                    type="number"
                    step="1"
                    value={formData.minStock}
                    onChange={(e) =>
                      setFormData({ ...formData, minStock: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Ακύρωση
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
                >
                  Αποθήκευση
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
