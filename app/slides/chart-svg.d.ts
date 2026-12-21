export interface ChartData {
  type?: string;
  title?: string;
  categories?: string[];
  series?: { name?: string; values: number[] }[];
}
export const CHART_TYPES: { id: 'column' | 'bar' | 'line' | 'pie'; label: string }[];
export const CHART_COLORS: string[];
export function chartSvg(chart: ChartData, opt?: { w?: number; h?: number; colors?: string[]; text?: string; bg?: string; font?: string }): string;
export function svgToPng(svg: string, w: number, h: number, ratio?: number): Promise<string>;
export function parseChartText(text: string): { categories: string[]; series: { name: string; values: number[] }[] };
export function chartToText(chart: ChartData): string;
