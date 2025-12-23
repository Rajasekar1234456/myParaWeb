/**
 * Device Token Utility
 * Generates and manages Device Token using UUID v7
 */

import { uuidv7 } from 'uuidv7';

/**
 * Generates a UUID v7 identifier
 * UUID v7 is time-ordered and includes timestamp information
 */
export const generateDeviceToken = (): string => {
  return uuidv7();
};

/**
 * Gets or generates a device token and stores it in localStorage
 * Device tokens should persist across sessions
 */
export const getOrCreateDeviceToken = (): string => {
  const STORAGE_KEY = 'device_token';
  
  let deviceToken = localStorage.getItem(STORAGE_KEY);
  
  if (!deviceToken) {
    deviceToken = generateDeviceToken();
    localStorage.setItem(STORAGE_KEY, deviceToken);
  }
  
  return deviceToken;
};

/**
 * Clears the device token from storage
 */
export const clearDeviceToken = (): void => {
  localStorage.removeItem('device_token');
};

