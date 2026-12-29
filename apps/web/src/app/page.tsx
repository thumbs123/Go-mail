import { redirect } from 'next/navigation';
import { getAuthenticatedUser } from '@/lib/auth-guard';

export default async function HomePage() {
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect('/login');
  }
  if (user.is_admin_pusat) {
    redirect('/dashboard/admin-pusat');
  }
  redirect('/dashboard');
}
