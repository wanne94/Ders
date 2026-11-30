import { Box } from '@mui/material';

const GridLayout = ({ 
  children,
  variant = 'default',
  minWidth,
  maxWidth,
  gap = 1,
  sx = {},
  ...props
}) => {
  // Predefined variants for common use cases
  const variants = {
    default: {
      minWidth: '300px',
      maxWidth: '350px'
    },
    daije: {
      minWidth: '300px',
      maxWidth: '350px'
    },
    lectures: {
      minWidth: '300px',
      maxWidth: '350px',
      // Kartica dersa ima tekst i sliku jedno do drugog, pa u pola širine telefona tekst nestane
      mobileColumns: 1
    },
    organizations: {
      minWidth: '300px',
      maxWidth: '350px'
    },
    compact: {
      minWidth: '280px',
      maxWidth: '320px'
    },
    wide: {
      minWidth: '400px',
      maxWidth: '500px'
    },
    extraWide: {
      minWidth: '500px',
      maxWidth: '600px'
    },
    cards: {
      minWidth: '280px',
      maxWidth: '320px'
    }
  };

  // Use variant settings or custom values
  const config = variants[variant] || variants.default;
  const finalMinWidth = minWidth || config.minWidth;
  const finalMaxWidth = maxWidth || config.maxWidth;

  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: `repeat(${config.mobileColumns || 2}, minmax(0, 1fr))`,
          sm: 'repeat(2, 1fr)',
          md: 'repeat(3, 1fr)',
          lg: 'repeat(4, 1fr)',
          xl: 'repeat(5, 1fr)'
        },
        gap: { xs: 1, sm: 1.5, md: gap },
        width: '100%',
        maxWidth: '100%',
        overflow: 'hidden',
        '& > *': {
          minWidth: 0,
          maxWidth: '100%'
        },
        ...sx
      }}
      {...props}
    >
      {children}
    </Box>
  );
};

// Export predefined variants as separate components for convenience
export const DaijeGrid = ({ children, ...props }) => (
  <GridLayout variant="daije" {...props}>
    {children}
  </GridLayout>
);

export const LecturesGrid = ({ children, ...props }) => (
  <GridLayout variant="lectures" {...props}>
    {children}
  </GridLayout>
);

export const OrganizationsGrid = ({ children, ...props }) => (
  <GridLayout variant="organizations" {...props}>
    {children}
  </GridLayout>
);

export const CompactGrid = ({ children, ...props }) => (
  <GridLayout variant="compact" {...props}>
    {children}
  </GridLayout>
);

export const WideGrid = ({ children, ...props }) => (
  <GridLayout variant="wide" {...props}>
    {children}
  </GridLayout>
);

export const ExtraWideGrid = ({ children, ...props }) => (
  <GridLayout variant="extraWide" {...props}>
    {children}
  </GridLayout>
);

export const CardsGrid = ({ children, ...props }) => (
  <GridLayout variant="cards" {...props}>
    {children}
  </GridLayout>
);

export default GridLayout; 