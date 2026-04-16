import '@/styles/globals.css';
import Layout from '@/components/layout/Layout';

export default function App({ Component, pageProps }) {
  // Auth pages (login, forgot, reset) opt out of the shell layout
  if (Component.noLayout) {
    return <Component {...pageProps} />;
  }

  // pageProps.user is injected by withAuthPage on every protected page
  return (
    <Layout user={pageProps.user ?? null}>
      <Component {...pageProps} />
    </Layout>
  );
}
