/** Evaluated in the actual renderer. Image/gradient backgrounds are flagged for
 * screenshot review rather than certified from an approximate solid color. */
export function sampleUiContrast() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const rgba = color => {
    context.clearRect(0, 0, 1, 1); context.fillStyle = color; context.fillRect(0, 0, 1, 1);
    const pixel = [...context.getImageData(0, 0, 1, 1).data]; pixel[3] /= 255; return pixel;
  };
  const over = (front, back) => {
    const alpha = front[3] + back[3] * (1 - front[3]);
    return [...[0, 1, 2].map(i => alpha ? (front[i] * front[3] + back[i] * back[3] * (1 - front[3])) / alpha : 0), alpha];
  };
  const luminance = color => color.slice(0, 3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
  const samples = []; const failures = []; const imageBackgrounds = [];
  for (const element of document.querySelectorAll('body *')) {
    const input = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;
    const placeholder = input && !element.value && element.placeholder;
    const direct = (input ? element.value || element.placeholder : element instanceof HTMLSelectElement ? element.selectedOptions[0]?.textContent ?? '' : [...element.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent.trim()).join(' ')).trim();
    if (!direct || element.closest('svg, .sr-only, [aria-hidden="true"], [inert]')) continue;
    const rect = element.getBoundingClientRect();
    if (rect.width < 3 || rect.height < 3 || rect.bottom < 0 || rect.top >= innerHeight || rect.right < 0 || rect.left >= innerWidth || !element.getClientRects().length) continue;
    const style = getComputedStyle(element, placeholder ? '::placeholder' : null);
    if (style.visibility !== 'visible') continue;
    let background = [0, 0, 0, 0], image = false, hidden = false;
    for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) {
      const s = getComputedStyle(ancestor);
      if (Number(s.opacity) < 1) { hidden = true; break; }
      if (s.backgroundImage !== 'none') image = true;
      background = over(background, rgba(s.backgroundColor));
      if (background[3] >= .999) break;
    }
    if (hidden) continue;
    if (image) { imageBackgrounds.push(direct.slice(0, 50)); continue; }
    background = over(background, [255, 255, 255, 1]);
    const foreground = over(rgba(style.color), background);
    const a = luminance(foreground), b = luminance(background);
    const ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    const fontSize = parseFloat(style.fontSize), weight = Number(style.fontWeight);
    const minimum = fontSize >= 24 || fontSize >= 18.66 && weight >= 700 ? 3 : 4.5;
    const sample = { text: direct.slice(0, 65), tag: element.tagName, class: element.className, ratio: Number(ratio.toFixed(2)), minimum, foreground: style.color, background: background.map(v => Math.round(v)) };
    samples.push(sample);
    if (ratio < minimum) failures.push(sample);
  }
  return { checked: samples.length, minimumRatio: Math.min(...samples.map(sample => sample.ratio)), failures, imageBackgrounds, samples };
}
