import { useState } from 'react';
import ConfirmationModal from '../ConfirmationModal';
import { Button } from '@/components/ui/button';

export default function ConfirmationModalExample() {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <Button onClick={() => setOpen(true)}>
        Show Modal
      </Button>
      <ConfirmationModal
        open={open}
        onConfirm={() => {
          console.log('Confirmed!');
          setOpen(false);
        }}
        onCancel={() => {
          console.log('Cancelled');
          setOpen(false);
        }}
        productName="Liquid Collagen Pure Nutrition"
        composition="Хидролизиран колаген (10 g), витамин C (80 mg)"
        confidence={95}
      />
    </div>
  );
}
