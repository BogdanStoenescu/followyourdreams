import { SupabaseConfigurationError } from './supabase/env.js';

export class HttpError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function isMissingAuthSession(error) {
  return error?.name === 'AuthSessionMissingError';
}

export function getApiErrorDetails(error) {
  if (error instanceof HttpError || error?.name === 'InputError') {
    return { message: error.message, status: error.status };
  }
  if (error instanceof SupabaseConfigurationError) {
    return { message: error.message, status: 503 };
  }
  if (error?.code === 'P0001' && error.message === 'Free accounts can have at most two dreams') {
    return { message: 'Free accounts can have at most two dreams.', status: 403 };
  }
  if (error?.code === 'P0001' && error.message === 'Only paid or admin accounts can set reminders') {
    return { message: 'Only paid or admin accounts can set reminders.', status: 403 };
  }
  if (error?.code === 'P0001' && error.message === 'Recurring action start date must be within the goal dates') {
    return { message: 'Recurring action start date must be within the goal dates.', status: 400 };
  }
  if (error?.code === 'P0001' && error.message === 'This occurrence cannot be completed before its period starts') {
    return { message: 'This occurrence cannot be completed before its period starts.', status: 409 };
  }
  if (error?.code === 'P0001' && error.message === 'This occurrence cannot be resolved before its period starts') {
    return { message: 'This occurrence cannot be resolved before its period starts.', status: 409 };
  }
  if (['PGRST204', 'PGRST205', '42P01', '42703'].includes(error?.code)) {
    return {
      message: 'The app database is not initialized. Run the Supabase migration, then retry.',
      status: 503
    };
  }
  return { message: 'Internal server error', status: 500, log: true };
}
