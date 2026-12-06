import { renderReport, type ReportOptions } from '../ui/report.js';
import { buildJsonReport, outputJson } from '../ui/json.js';
import { displayError, displayInfo, displaySuccess, displayWarning } from '../ui/messages.js';
import type { AnalysisResult } from '../types/index.js';

export { buildJsonReport, outputJson };
export { displayError, displayInfo, displaySuccess, displayWarning };
export type { ReportOptions };

/**
 * Display analysis results in the terminal.
 */
export function displayTable(result: AnalysisResult, options: ReportOptions = {}): void {
  console.log(renderReport(result, options));
}
