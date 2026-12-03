import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import {
  Alert, Box, Button, CircularProgress, Container, Typography
} from '@mui/material';
import { jwtDecode } from 'jwt-decode';
import PageLayout from '@/components/PageLayout';
import api from '@/utils/axiosConfig';
import { getToken } from '@/utils/authHelpers';
import ScrapedCandidates, { errorMessage } from '@/components/dashboard/ScrapedCandidates';

const ScrapedLecturesPage = () => {
  const router = useRouter();
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const token = getToken();
    if (!token) {
      router.push('/auth');
      return;
    }
    try {
      if (['admin', 'super_admin'].includes(jwtDecode(token).role)) setIsAuthorized(true);
      else router.push('/');
    } catch (e) {
      router.push('/auth');
    }
  }, [router]);

  const load = useCallback(async () => {
    setError('');
    try {
      const [candidates, daije, organizations] = await Promise.all([
        api.get('/scraped-lectures'),
        api.get('/admin/daije'),
        api.get('/admin/organizations')
      ]);
      setData({ candidates: candidates.data, daije: daije.data, organizations: organizations.data });
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    if (isAuthorized) load();
  }, [isAuthorized, load]);

  const handleDone = (id, action) => {
    setNotice(action === 'approve' ? 'Predavanje je objavljeno.' : 'Kandidat je odbijen.');
    setData((d) => ({ ...d, candidates: d.candidates.filter((c) => c._id !== id) }));
  };

  if (!isAuthorized) return null;

  return (
    <PageLayout>
      <Head>
        <title>Uvezena predavanja - Ders.ba</title>
      </Head>

      <Container maxWidth="lg" sx={{ mt: 4, mb: 4 }}>
        <Button onClick={() => router.push('/dashboard')}>← Dashboard</Button>
        <Typography variant="h4" component="h1" sx={{ mb: 3 }}>
          Uvezena predavanja na čekanju
        </Typography>

        {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}
        {error && (
          <Alert severity="error" sx={{ mb: 2 }} action={<Button onClick={load}>Pokušaj ponovo</Button>}>{error}</Alert>
        )}
        {!data && !error && (
          <Box display="flex" justifyContent="center" py={10}><CircularProgress /></Box>
        )}
        {data && !data.candidates.length && <Alert severity="info">Nema kandidata na čekanju.</Alert>}
        {data?.candidates.length > 0 && (
          <ScrapedCandidates
            candidates={data.candidates}
            daije={data.daije}
            organizations={data.organizations}
            onDone={handleDone}
          />
        )}
      </Container>
    </PageLayout>
  );
};

export default ScrapedLecturesPage;

export async function getServerSideProps() {
  return { props: {} };
}
