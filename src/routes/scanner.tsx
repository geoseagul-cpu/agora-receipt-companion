import { createFileRoute } from '@tanstack/react-router';
import { MobileScannerView } from '../components/pos/scanner/MobileScannerView';

export const Route = createFileRoute('/scanner')({
  component: MobileScannerView,
});
