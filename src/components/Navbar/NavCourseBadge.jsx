import { Badge } from '@chakra-ui/react';
import PropTypes from 'prop-types';
import useTranslation from 'next-translate/useTranslation';
import Text from '../Text';

function NavCourseBadge({ show }) {
  const { t } = useTranslation('navbar');

  if (!show) return null;

  return (
    <Badge
      ml="8px"
      px="6px"
      py="1px"
      borderRadius="full"
      bg="green.light"
      color="green.500"
      textTransform="none"
      fontWeight={600}
      flexShrink={0}
    >
      <Text size="xs" fontWeight={600} color="green.500">
        {t('course-unlocked', {}, { default: 'Unlocked' })}
      </Text>
    </Badge>
  );
}

NavCourseBadge.propTypes = {
  show: PropTypes.bool,
};

NavCourseBadge.defaultProps = {
  show: false,
};

export default NavCourseBadge;
