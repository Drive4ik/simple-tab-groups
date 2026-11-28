// a module that reads its own query: every query is an instance of its own

export const CHANNEL_NAME = new URL(import.meta.url).searchParams.get('channel') ?? 'sample';

export const channel = new BroadcastChannel(CHANNEL_NAME);
