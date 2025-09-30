import { useState } from 'react';
import AnalysisModal from '../AnalysisModal';
import { Button } from '@/components/ui/button';

export default function AnalysisModalExample() {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <Button onClick={() => setOpen(true)}>
        Show Analysis
      </Button>
      <AnalysisModal
        open={open}
        onClose={() => setOpen(false)}
        productName="Liquid Collagen Pure Nutrition"
        overallRating={87}
      />
    </div>
  );
}
