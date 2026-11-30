import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import {
  Alert, Box, Button, Card, CardContent, Chip, CircularProgress, Container,
  Grid, Link, MenuItem, TextField, Typography
} from '@mui/material';
import { jwtDecode } from 'jwt-decode';
import PageLayout from '@/components/PageLayout';
import api from '@/utils/axiosConfig';
import { getToken } from '@/utils/authHelpers';
import { getImageUrl } from '@/utils/imageUtils';

const SOURCE_LABELS = { fb_post: 'FB objava', fb_event: 'FB event', ig_post: 'Instagram' };
const errorMessage = (error) => error.response?.data?.message || error.message;

const toForm = ({ extracted = {}, matchedDaijaId, organizationId }) => ({
  title: extracted.title || '',
  daija: matchedDaijaId?._id || '',
  date: extracted.date || '',
  time: extracted.time || '',
  city: extracted.city || '',
  address: extracted.address || '',
  organizationId: organizationId?._id || '',
  organization: organizationId?.name?.trim() || extracted.organizationName || ''
});

const CandidateCard = ({ candidate, daije, organizations, onDone }) => {
  const [form, setForm] = useState(() => toForm(candidate));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const extracted = candidate.extracted || {};

  const set = (field) => (event) => setForm((f) => ({ ...f, [field]: event.target.value }));

  const selectOrganization = (event) => {
    const org = organizations.find((o) => o._id === event.target.value);
    setForm((f) => ({
      ...f,
      organizationId: event.target.value,
      organization: org ? (org.name || '').trim() : f.organization
    }));
  };

  const submit = async (action) => {
    setBusy(true);
    setError('');
    try {
      await api.post(`/scraped-lectures/${candidate._id}/${action}`, action === 'approve' ? form : {});
      onDone(candidate._id, action);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  const field = (name, label, { sm = 6, ...props } = {}) => (
    <Grid item xs={12} sm={sm}>
      <TextField fullWidth size="small" label={label} value={form[name]} onChange={set(name)} {...props} />
    </Grid>
  );

  return (
    <Card sx={{ mb: 3 }}>
      <CardContent>
        <Box display="flex" flexWrap="wrap" alignItems="center" gap={1} mb={2}>
          <Chip size="small" label={SOURCE_LABELS[candidate.source] || candidate.source} />
          <Chip size="small" variant="outlined" label={`Sigurnost ${Math.round((extracted.confidence || 0) * 100)}%`} />
          {extracted.recurring && <Chip size="small" color="warning" label="Ponavljajuće, provjeri datum" />}
          <Link href={candidate.sourceUrl} target="_blank" rel="noopener noreferrer">Izvorna objava</Link>
        </Box>

        {extracted.notes && <Alert severity="info" sx={{ mb: 2 }}>{extracted.notes}</Alert>}
        {candidate.error && <Alert severity="warning" sx={{ mb: 2 }}>{candidate.error}</Alert>}

        <Grid container spacing={2}>
          <Grid item xs={12} md={4}>
            {candidate.image ? (
              <a href={getImageUrl(candidate.image)} target="_blank" rel="noopener noreferrer">
                <Box component="img" src={getImageUrl(candidate.image)} alt="Plakat" sx={{ width: '100%', borderRadius: 1 }} />
              </a>
            ) : (
              <Alert severity="info">Nema plakata. Pri odobravanju se pravi placeholder.</Alert>
            )}
          </Grid>
          <Grid item xs={12} md={8}>
            <Grid container spacing={2}>
              {field('title', 'Naslov', { sm: 12, inputProps: { maxLength: 120 } })}
              {field('daija', 'Daija', {
                select: true,
                sm: 12,
                helperText: extracted.daijaName ? `U objavi: ${extracted.daijaName}` : 'Predavač nije prepoznat u objavi',
                children: [
                  <MenuItem key="" value="">Bez daije</MenuItem>,
                  ...daije.map((d) => <MenuItem key={d._id} value={d._id}>{d.name}</MenuItem>)
                ]
              })}
              {field('date', 'Datum', { type: 'date', InputLabelProps: { shrink: true } })}
              {field('time', 'Vrijeme', {
                placeholder: 'HH:mm',
                helperText: extracted.afterPrayer ? `Termin je vezan za namaz (${extracted.afterPrayer}). Ostavi prazno za prikaz uz vaktiju.` : undefined
              })}
              {field('city', 'Grad')}
              {field('address', 'Adresa / mjesto')}
              {field('organizationId', 'Udruženje', {
                select: true,
                onChange: selectOrganization,
                children: [
                  <MenuItem key="" value="">Bez udruženja</MenuItem>,
                  ...organizations.map((o) => <MenuItem key={o._id} value={o._id}>{o.name}</MenuItem>)
                ]
              })}
              {field('organization', 'Naziv organizatora')}
            </Grid>
          </Grid>
        </Grid>

        {candidate.rawText && (
          <Box component="details" mt={2} textAlign="left">
            <summary>Tekst objave</summary>
            <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', mt: 1 }}>{candidate.rawText}</Typography>
          </Box>
        )}

        {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}

        <Box display="flex" gap={2} mt={2}>
          <Button variant="contained" color="success" disabled={busy} onClick={() => submit('approve')}>Odobri</Button>
          <Button variant="outlined" color="error" disabled={busy} onClick={() => submit('reject')}>Odbij</Button>
        </Box>
      </CardContent>
    </Card>
  );
};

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
        <Button onClick={() => router.push('/admin')}>← Admin Panel</Button>
        <Typography variant="h4" component="h1" sx={{ mb: 3 }}>
          Uvezena predavanja na čekanju{data ? ` (${data.candidates.length})` : ''}
        </Typography>

        {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}
        {error && (
          <Alert severity="error" sx={{ mb: 2 }} action={<Button onClick={load}>Pokušaj ponovo</Button>}>{error}</Alert>
        )}
        {!data && !error && (
          <Box display="flex" justifyContent="center" py={10}><CircularProgress /></Box>
        )}
        {data && !data.candidates.length && <Alert severity="info">Nema kandidata na čekanju.</Alert>}
        {data?.candidates.map((candidate) => (
          <CandidateCard
            key={candidate._id}
            candidate={candidate}
            daije={data.daije}
            organizations={data.organizations}
            onDone={handleDone}
          />
        ))}
      </Container>
    </PageLayout>
  );
};

export default ScrapedLecturesPage;

export async function getServerSideProps() {
  return { props: {} };
}
