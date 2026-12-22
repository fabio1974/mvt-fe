import { seedUsers, waitBackend } from './fixtures';

export default async function globalSetup() {
  await waitBackend(60_000);
  seedUsers();
}
