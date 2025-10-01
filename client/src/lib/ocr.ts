// OCR and product recognition utilities

export async function visionScanImage(imageFile: File) {
  const formData = new FormData();
  formData.append('image', imageFile);

  const response = await fetch('/api/vision-search', {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ message: 'Неизвестна грешка' }));
    throw new Error(errorData.message || 'Failed to scan image with Vision AI');
  }

  const data = await response.json();
  return data;
}

export async function scanImage(imageFile: File): Promise<string> {
  const formData = new FormData();
  formData.append('image', imageFile);

  const response = await fetch('/api/ocr/scan', {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    throw new Error('Failed to scan image');
  }

  const data = await response.json();
  return data.text;
}

export async function analyzeProduct(text: string) {
  const response = await fetch('/api/analyze', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text }),
  });

  if (!response.ok) {
    throw new Error('Failed to analyze product');
  }

  return response.json();
}

export async function searchOnline(query: string) {
  const response = await fetch('/api/search-online', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query }),
  });

  if (!response.ok) {
    throw new Error('Failed to search online');
  }

  return response.json();
}

export async function captureFromCamera(): Promise<File> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.capture = 'environment';

    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
        resolve(file);
      } else {
        reject(new Error('No file selected'));
      }
    };

    input.click();
  });
}
