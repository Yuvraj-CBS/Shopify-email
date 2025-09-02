/**
 * Client-side CSV generation utilities
 */
import type { GenerationRequest, GenerationResult } from "@prisma/client";

export interface EmailPlanForCSV {
  sendDate: Date;
  subject: string;
  body: string;
  displayText?: string;
  productTitle?: string;
  productImageUrl?: string;
  productLink?: string;
  ctaButton?: string;
  stock?: number;
}

// Type for JSON-serialized data from Remix
export interface SerializedPlan {
  id: number;
  storeId: number;
  title: string;
  month: string;
  collection: string;
  frequencyPerWeek: number;
  status: string;
  requestedAt: string; // JSON serialized date
}

export interface SerializedResult {
  id: number;
  requestId: number;
  subject: string;
  body: string;
  displayText: string | null;
  productTitle: string | null;
  productImageUrl: string | null;
  productLink: string | null;
  ctaButton: string | null;
  stock: number | null;
  sendDate: string | null; // JSON serialized date
  createdAt: string; // JSON serialized date
}

export class CSVClientService {
  public generateCSVData(plan: SerializedPlan, results: SerializedResult[]): string {
    const headers = [
      'Send Date',
      'Send Time', 
      'Subject',
      'Body',
      'Display Text',
      'Product Title',
      'Product URL',
      'Product Image',
      'CTA Button',
      'Stock',
      'Week Number',
      'Day of Week'
    ];

    const rows = results.map((result) => {
      const sendDate = new Date(result.sendDate || new Date());
      const weekNumber = Math.ceil((sendDate.getDate() + new Date(sendDate.getFullYear(), sendDate.getMonth(), 1).getDay()) / 7);
      
      return [
        sendDate.toLocaleDateString('en-US', { 
          year: 'numeric', 
          month: '2-digit', 
          day: '2-digit' 
        }),
        '09:00 AM', // Default send time
        result.subject,
        result.body,
        result.displayText || '',
        result.productTitle || '',
        result.productLink || '',
        result.productImageUrl || '',
        result.ctaButton || '',
        result.stock?.toString() || '',
        weekNumber.toString(),
        sendDate.toLocaleDateString('en-US', { weekday: 'long' })
      ];
    });

    // Combine headers and rows
    const csvContent = [headers, ...rows]
      .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    return csvContent;
  }

  public downloadCSV(csvContent: string, filename: string): void {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    
    if (link.download !== undefined) {
      const url = URL.createObjectURL(blob);
      link.setAttribute('href', url);
      link.setAttribute('download', filename);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  }
}
