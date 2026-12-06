import React, { useState } from 'react';
import { Package, Smartphone, FileText, Settings, Users, BarChart3 } from 'lucide-react';
import ProductsTab from './ProductsTab';
import MobileScannerModal from './MobileScannerModal';

interface Product {
  id: string;
  sku: string;
  barcode?: string;
  name: string;
  stock: number;
  price: number;
  category?: string;
}

interface AdminScreenProps {
  products: Product[];
  onUpdateProducts: (updatedProducts: Product[]) => void;
  onAddReceivingOrder?: (items: { barcode: string; qty: number }[]) => void;
}

export const AdminScreen: React.FC<AdminScreenProps> = ({
  products,
  onUpdateProducts,
  onAddReceivingOrder,
}) => {
  const [activeTab, setActiveTab] = useState<'products' | 'orders' | 'users' | 'settings'>('products');
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Header */}
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-indigo-600 text-white rounded-lg">
            <BarChart3 className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Πίνακας Διαχείρισης</h1>
            <p className="text-xs text-slate-500">Διαχείριση Αποθήκης, Ειδών & Παραστατικών</p>
          </div>
        </div>

        {/* Mobile Scanner Trigger Button */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsScannerOpen(true)}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg shadow-sm transition-colors"
          >
            <Smartphone className="w-4 h-4" />
            <span>Mobile Scanner</span>
          </button>
        </div>
      </header>

      {/* Navigation Tabs */}
      <nav className="bg-white border-b border-slate-200 px-6 flex gap-6 overflow-x-auto">
        <button
          onClick={() => setActiveTab('products')}
          className={`flex items-center gap-2 py-3.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'products'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>Προϊόντα & Αποθήκη</span>
        </button>

        <button
          onClick={() => setActiveTab('orders')}
          className={`flex items-center gap-2 py-3.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'orders'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Παραστατικά</span>
        </button>

        <button
          onClick={() => setActiveTab('users')}
          className={`flex items-center gap-2 py-3.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'users'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Χρήστες</span>
        </button>

        <button
          onClick={() => setActiveTab('settings')}
          className={`flex items-center gap-2 py-3.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
            activeTab === 'settings'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Settings className="w-4 h-4" />
          <span>Ρυθμίσεις</span>
        </button>
      </nav>

      {/* Main Content Area */}
      <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
        {activeTab === 'products' && (
          <ProductsTab
            products={products}
            onUpdateProducts={onUpdateProducts}
            onOpenScanner={() => setIsScannerOpen(true)}
          />
        )}

        {activeTab === 'orders' && (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500">
            <FileText className="w-10 h-10 mx-auto mb-3 text-slate-400" />
            <p className="font-medium text-slate-700">Ιστορικό Παραστατικών & Παραλαβών</p>
            <p className="text-sm mt-1">Επιλέξτε «Νέα Παραλαβή» για καταχώρηση με barcode scanner.</p>
          </div>
        )}

        {activeTab === 'users' && (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500">
            <Users className="w-10 h-10 mx-auto mb-3 text-slate-400" />
            <p className="font-medium text-slate-700">Διαχείριση Χρηστών & Δικαιωμάτων</p>
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500">
            <Settings className="w-10 h-10 mx-auto mb-3 text-slate-400" />
            <p className="font-medium text-slate-700">Γενικές Ρυθμίσεις Εφαρμογής</p>
          </div>
        )}
      </main>

      {/* Mobile Scanner Modal */}
      {isScannerOpen && (
        <MobileScannerModal
          isOpen={isScannerOpen}
          onClose={() => setIsScannerOpen(false)}
          products={products}
          onApplyInventory={(scannedItems) => {
            const updated = products.map((prod) => {
              const match = scannedItems.find(
                (item) => item.barcode === prod.barcode || item.barcode === prod.sku
              );
              return match ? { ...prod, stock: match.qty } : prod;
            });
            onUpdateProducts(updated);
            setIsScannerOpen(false);
          }}
          onApplyReceiving={(scannedItems) => {
            if (onAddReceivingOrder) {
              onAddReceivingOrder(scannedItems);
            }
            setIsScannerOpen(false);
          }}
        />
      )}
    </div>
  );
};

export default AdminScreen;
