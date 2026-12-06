import chalk from 'chalk';
import { symbols } from './theme.js';

/**
 * Display an error message.
 */
export function displayError(message: string): void {
  console.error(chalk.red(`${symbols.fail} Error: ${message}`));
}

/**
 * Display a success message.
 */
export function displaySuccess(message: string): void {
  console.log(chalk.green(`${symbols.success} ${message}`));
}

/**
 * Display a warning message.
 */
export function displayWarning(message: string): void {
  console.log(chalk.yellow(`${symbols.warning} ${message}`));
}

/**
 * Display an info message.
 */
export function displayInfo(message: string): void {
  console.log(chalk.blue(`${symbols.info} ${message}`));
}
