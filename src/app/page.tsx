import { redirect } from 'next/navigation';

/** The console is the product; there is no marketing page to land on. */
export default function Root() {
  redirect('/dashboard');
}
