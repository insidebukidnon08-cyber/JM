import { DELIVERY_OPTION_LABELS, type BusinessSettings, type CartItem, type DeliveryOption, type PaymentMethod } from '../types';
import { formatPhp } from './firestoreStore';

export interface ReceiptData {
  orderCode: string;
  paymentMethod: PaymentMethod;
  deliveryOption: DeliveryOption;
  customerName?: string;
  subtotal?: number;
  designFee?: number;
  rushFee?: number;
  bulkDiscountAmount?: number;
  bulkDiscountPercent?: number;
  discountAmount?: number;
  deliveryFee?: number;
  totalAmount?: number;
  items?: CartItem[];
  createdAt?: string;
}

function getPaymentLabel(method: PaymentMethod): string {
  if (method === 'ONLINE_GCASH' || method === 'ONLINE_MARIBANK') {
    return 'Pending Verification';
  }
  if (method === 'STORE_PICKUP') {
    return 'Store Pickup';
  }
  return 'Cash on Delivery';
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

export function downloadReceiptImage(receipt: ReceiptData, settings: BusinessSettings): void {
  const scale = 2;
  const width = 640;
  const padX = 44;
  const innerW = width - padX * 2;
  const dateLabel =
    receipt.createdAt ||
    new Date().toLocaleString('en-PH', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });

  // Measure dynamic height first using a scratch canvas
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) return;

  mctx.font = '400 13px "Poppins", system-ui, sans-serif';
  const bizAddressLines = wrapText(
    mctx,
    `${settings.businessAddress} · Contact: ${settings.contactNumber}`,
    innerW - 20,
  );

  const items = receipt.items || [];
  let itemsHeight = 0;
  const preparedItems = items.map((item) => {
    mctx.font = '600 14px "Poppins", system-ui, sans-serif';
    const nameText = `${item.product.name} × ${item.quantity} ${item.product.unitLabel || 'pcs'}`;
    const nameLines = wrapText(mctx, nameText, innerW - 150);

    let specLines: string[] = [];
    if (item.specifications) {
      mctx.font = '400 12px "Poppins", system-ui, sans-serif';
      specLines = wrapText(mctx, `Specs: ${item.specifications}`, innerW - 150);
    }

    const rowH = Math.max(52, 24 + nameLines.length * 19 + specLines.length * 16);
    itemsHeight += rowH;
    return {
      nameLines,
      specLines,
      price: formatPhp(item.product.basePrice * item.quantity),
      rowH,
    };
  });

  const hasDesignFee = Number(receipt.designFee || 0) > 0;
  const hasRushFee = Number(receipt.rushFee || 0) > 0;
  const hasBulkDiscount = Number(receipt.bulkDiscountAmount || 0) > 0;
  const hasDiscount = Number(receipt.discountAmount || 0) > 0;
  const extraRows =
    (hasDesignFee ? 1 : 0) + (hasRushFee ? 1 : 0) + (hasBulkDiscount ? 1 : 0) + (hasDiscount ? 1 : 0);
  const topSectionH = 210 + bizAddressLines.length * 18;
  const statusCardH = 104;
  const itemsSectionH = preparedItems.length > 0 ? 48 + itemsHeight + 16 : 0;
  const summaryCardH = 122 + extraRows * 26;
  const footerH = 74;
  const totalHeight = topSectionH + statusCardH + 24 + itemsSectionH + summaryCardH + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = totalHeight * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(scale, scale);

  // Background
  ctx.fillStyle = '#FFF9FC';
  ctx.fillRect(0, 0, width, totalHeight);

  // Main white card
  const cardPad = 20;
  const cardX = cardPad;
  const cardY = cardPad;
  const cardW = width - cardPad * 2;
  const cardH = totalHeight - cardPad * 2;

  ctx.save();
  roundRect(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#FCE4EC';
  ctx.stroke();
  ctx.restore();

  // Green Check Badge at top
  const centerX = width / 2;
  let y = 78;

  ctx.beginPath();
  ctx.arc(centerX, y, 32, 0, Math.PI * 2);
  ctx.fillStyle = '#D1FAE5';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(centerX, y, 22, 0, Math.PI * 2);
  ctx.fillStyle = '#10B981';
  ctx.fill();

  // Checkmark stroke
  ctx.beginPath();
  ctx.moveTo(centerX - 9, y + 0.5);
  ctx.lineTo(centerX - 2.5, y + 7);
  ctx.lineTo(centerX + 9.5, y - 6.5);
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  y += 58;

  // Business Name
  ctx.textAlign = 'center';
  ctx.fillStyle = '#29232A';
  ctx.font = '700 22px "Poppins", system-ui, sans-serif';
  ctx.fillText(settings.businessName, centerX, y);
  y += 24;

  // Address & Contact
  ctx.fillStyle = '#89818A';
  ctx.font = '400 13px "Poppins", system-ui, sans-serif';
  for (const line of bizAddressLines) {
    ctx.fillText(line, centerX, y);
    y += 18;
  }

  y += 14;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.strokeStyle = '#FCE4EC';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  y += 22;

  // Greeting & Status box
  roundRect(ctx, padX, y, innerW, statusCardH, 16);
  ctx.fillStyle = '#FFF9FC';
  ctx.fill();
  ctx.strokeStyle = '#FCE4EC';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#F43F78';
  ctx.font = '600 13px "Poppins", system-ui, sans-serif';
  ctx.fillText(
    receipt.customerName ? `Hello, ${receipt.customerName}!` : 'Thank you for ordering!',
    padX + 18,
    y + 30,
  );

  ctx.fillStyle = '#29232A';
  ctx.font = '700 16px "Poppins", system-ui, sans-serif';
  ctx.fillText(`Order #${receipt.orderCode}`, padX + 18, y + 56);

  ctx.fillStyle = '#89818A';
  ctx.font = '400 12px "Poppins", system-ui, sans-serif';
  ctx.fillText(`Date: ${dateLabel}`, padX + 18, y + 79);

  // Payment badge on right
  const badgeText = getPaymentLabel(receipt.paymentMethod);
  ctx.font = '600 12px "Poppins", system-ui, sans-serif';
  const badgeW = ctx.measureText(badgeText).width + 24;
  const badgeX = width - padX - 18 - badgeW;
  const badgeY = y + 20;
  roundRect(ctx, badgeX, badgeY, badgeW, 26, 13);
  ctx.fillStyle = '#D1FAE5';
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#065F46';
  ctx.fillText(badgeText, badgeX + badgeW / 2, badgeY + 17);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#89818A';
  ctx.font = '400 11.5px "Poppins", system-ui, sans-serif';
  ctx.fillText(
    `Delivery: ${DELIVERY_OPTION_LABELS[receipt.deliveryOption]}`,
    width - padX - 18,
    y + 72,
  );

  y += statusCardH + 24;

  // Itemized section
  if (preparedItems.length > 0) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#29232A';
    ctx.font = '600 12px "Poppins", system-ui, sans-serif';
    ctx.fillText('ITEMIZED PRINT SERVICES / PRODUCTS', padX, y + 14);
    y += 26;

    roundRect(ctx, padX, y, innerW, itemsHeight, 16);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#FCE4EC';
    ctx.lineWidth = 1;
    ctx.stroke();

    let itemY = y;
    preparedItems.forEach((item, idx) => {
      if (idx > 0) {
        ctx.beginPath();
        ctx.moveTo(padX, itemY);
        ctx.lineTo(width - padX, itemY);
        ctx.strokeStyle = '#FCE4EC';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      let lineY = itemY + 24;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#29232A';
      ctx.font = '600 14px "Poppins", system-ui, sans-serif';
      for (const nLine of item.nameLines) {
        ctx.fillText(nLine, padX + 16, lineY);
        lineY += 19;
      }

      if (item.specLines.length > 0) {
        ctx.fillStyle = '#89818A';
        ctx.font = '400 12px "Poppins", system-ui, sans-serif';
        for (const sLine of item.specLines) {
          ctx.fillText(sLine, padX + 16, lineY);
          lineY += 16;
        }
      }

      ctx.textAlign = 'right';
      ctx.fillStyle = '#29232A';
      ctx.font = '600 14px "JetBrains Mono", monospace';
      ctx.fillText(item.price, width - padX - 16, itemY + 28);

      itemY += item.rowH;
    });

    y += itemsHeight + 22;
  }

  // Summary box
  roundRect(ctx, padX, y, innerW, summaryCardH, 16);
  ctx.fillStyle = '#FFF9FC';
  ctx.fill();
  ctx.strokeStyle = '#FCE4EC';
  ctx.lineWidth = 1;
  ctx.stroke();

  let sy = y + 28;
  const drawSummaryRow = (label: string, value: string, labelColor: string, valueColor: string) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = labelColor;
    ctx.font = '500 13px "Poppins", system-ui, sans-serif';
    ctx.fillText(label, padX + 18, sy);

    ctx.textAlign = 'right';
    ctx.fillStyle = valueColor;
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.fillText(value, width - padX - 18, sy);
    sy += 26;
  };

  drawSummaryRow('Subtotal', formatPhp(receipt.subtotal || 0), '#89818A', '#29232A');
  if (hasDesignFee) {
    drawSummaryRow('Design Service Fee', formatPhp(receipt.designFee || 0), '#89818A', '#29232A');
  }
  if (hasRushFee) {
    drawSummaryRow('Rush Order Fee', formatPhp(receipt.rushFee || 0), '#B45309', '#B45309');
  }
  if (hasBulkDiscount) {
    drawSummaryRow(
      `Bulk Discount${receipt.bulkDiscountPercent ? ` (${receipt.bulkDiscountPercent}%)` : ''}`,
      `-${formatPhp(receipt.bulkDiscountAmount || 0)}`,
      '#047857',
      '#047857',
    );
  }
  if (hasDiscount) {
    drawSummaryRow(
      'Christmas Promo Discount',
      `-${formatPhp(receipt.discountAmount || 0)}`,
      '#047857',
      '#047857',
    );
  }
  drawSummaryRow('Delivery Fee', formatPhp(receipt.deliveryFee || 0), '#89818A', '#29232A');

  sy -= 4;
  ctx.beginPath();
  ctx.moveTo(padX + 18, sy);
  ctx.lineTo(width - padX - 18, sy);
  ctx.strokeStyle = '#FCE4EC';
  ctx.lineWidth = 1;
  ctx.stroke();
  sy += 28;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#29232A';
  ctx.font = '700 15px "Poppins", system-ui, sans-serif';
  ctx.fillText('Total Amount Due', padX + 18, sy);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#F43F78';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(formatPhp(receipt.totalAmount || 0), width - padX - 18, sy + 2);

  y += summaryCardH + 28;

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#89818A';
  ctx.font = '400 12px "Poppins", system-ui, sans-serif';
  ctx.fillText(`Thank you for supporting ${settings.businessName}!`, centerX, y);

  // Trigger download
  const safeCode = receipt.orderCode.replace(/[^a-zA-Z0-9_-]/g, '');
  const link = document.createElement('a');
  link.download = `Receipt-${safeCode || 'Order'}.png`;
  link.href = canvas.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
