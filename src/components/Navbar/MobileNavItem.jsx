import {
  Box,
  Flex,
  Text,
  Stack,
  Collapse,
  useColorModeValue,
  useDisclosure,
  Accordion,
  AccordionItem,
  AccordionButton,
  AccordionIcon,
  AccordionPanel,
} from '@chakra-ui/react';
import PropTypes from 'prop-types';
import Image from 'next/image';
import NextChakraLink from '../NextChakraLink';
import Icon from '../Icon';
import { isAbsoluteUrl } from '../../utils/url';
import useStyle from '../../hooks/useStyle';
import NavCourseBadge from './NavCourseBadge';

function MobileItem({
  label, subMenu, href, onClickLink, description, icon, with_popover: withPopover, image,
}) {
  const { isOpen, onToggle } = useDisclosure();
  const { hexColor, lightColor, borderColor } = useStyle();
  const bordercolor2 = useColorModeValue('gray.200', 'gray.900');

  const existsSubMenu = subMenu?.length > 0;
  const withPopoverActive = withPopover?.active;
  const existsItemWithPopover = existsSubMenu || withPopoverActive;
  const itemSubMenu = existsSubMenu && subMenu.map((l) => {
    const isLessons = l.slug === 'lessons';
    if (isLessons) {
      return ({
        ...l,
        subMenu: [...l.subMenuContent],
      });
    }
    return l;
  });

  return (
    <Stack spacing={4}>
      {!subMenu && (
        <Box>
          <NextChakraLink
            py={2}
            href={href}
            target={isAbsoluteUrl(href) ? '_blank' : undefined}
            rel={isAbsoluteUrl(href) ? 'noopener noreferrer' : undefined}
            display="flex"
            onClick={onClickLink}
            justifyContent="space-between"
            align="center"
            _hover={{
              textDecoration: 'none',
              color: 'blue.default',
            }}
          >
            <Text fontWeight={400}>
              {label}
            </Text>
          </NextChakraLink>
        </Box>
      )}
      {existsItemWithPopover && (
        <Flex
          py={2}
          justifyContent="left"
          gridGap="10px"
          align="center"
          cursor="pointer"
          onClick={subMenu && onToggle}
          _hover={{
            textDecoration: 'none',
          }}
        >
          <Text fontWeight={400}>
            {label}
          </Text>
          <Box
            display="flex"
            onClick={(e) => e.preventDefault()}
            transition="all .25s ease-in-out"
            transform={isOpen ? 'rotate(90deg)' : 'rotate(0deg)'}
          >
            <Icon icon="arrowRight" color="currentColor" width="12px" height="12px" />
          </Box>
        </Flex>
      )}

      <Collapse in={isOpen} animateOpacity style={{ marginTop: '0!important' }}>
        <Stack
          pl={4}
          borderLeft="2px solid"
          borderColor={borderColor}
          align="start"
        >
          <Flex
            flexDirection="column"
            padding={withPopoverActive ? '0px' : '0 0 20px 0'}
            gridGap="15px"
            borderBottom={withPopoverActive ? 0 : 1}
            borderStyle="solid"
            borderColor={bordercolor2}
            alignItems="start"
            color={lightColor}
          >
            <Box width="auto">
              {image ? (
                <Image src={image} width={105} height={35} style={{ objectFit: 'cover', height: '35px' }} />
              ) : (
                icon && <Icon icon={icon} width="50px" height="50px" color={hexColor.blueDefault} />
              )}
            </Box>
            <Box display="flex" flexDirection="column">
              <Text size="xl" fontWeight={900}>
                {label}
              </Text>
              <Text color={lightColor} fontWeight={500}>
                {description}
              </Text>
              {withPopoverActive && (
                <NextChakraLink
                  href={withPopover.link}
                  key={withPopover.link}
                  display="block"
                  p="0.8rem 0"
                  width="max-content"
                  style={{ borderRadius: '5px' }}
                >
                  {withPopover?.title}
                  <Icon icon="arrowRight" width="12px" height="12px" color={hexColor.blueDefault} style={{ display: 'inline', marginLeft: '8px' }} />
                </NextChakraLink>
              )}
            </Box>
          </Flex>

          {itemSubMenu
            && itemSubMenu.map((child) => {
              if (child.type === 'header') {
                return (
                  <Text key={child.label} fontWeight="bold" pt={4} pb={2} color={useColorModeValue('gray.600', 'gray.400')}>
                    {child.label}
                  </Text>
                );
              }
              if (child.type === 'description') {
                return (
                  <Text key={child.label} fontSize="sm" pb={2} color={lightColor}>
                    {child.label}
                  </Text>
                );
              }
              if (child.subMenu) {
                return (
                  <Accordion key={child.label} allowMultiple width="100%">
                    <AccordionItem border="0">
                      <AccordionButton>
                        <Box flex="1" textAlign="left">
                          {child.label}
                        </Box>
                        <AccordionIcon />
                      </AccordionButton>
                      <AccordionPanel pb={4}>
                        {child.description && (
                          <Text fontSize="14px" textAlign="left" pb="15px">
                            {child.description}
                          </Text>
                        )}
                        <Box display="flex" flexDirection="column" gridGap="15px">
                          {child.subMenu.map((l) => (
                            <NextChakraLink
                              key={l.label}
                              onClick={onClickLink}
                              color="blue.default"
                              style={{ textDecoration: 'none' }}
                              href={l.href}
                            >
                              {l.label}
                            </NextChakraLink>
                          ))}
                        </Box>
                      </AccordionPanel>
                    </AccordionItem>
                  </Accordion>
                );
              }
              return (
                <NextChakraLink
                  key={child.label}
                  onClick={onClickLink}
                  color="blue.default"
                  style={{ textDecoration: 'none' }}
                  py={2}
                  href={child.href}
                  display="flex"
                  alignItems="center"
                >
                  {child.label}
                  <NavCourseBadge show={child.hasCourseAccess} />
                </NextChakraLink>
              );
            })}
        </Stack>
      </Collapse>
    </Stack>
  );
}

MobileItem.propTypes = {
  label: PropTypes.string.isRequired,
  description: PropTypes.string,
  icon: PropTypes.string,
  href: PropTypes.string,
  subMenu: PropTypes.arrayOf(
    PropTypes.shape({
      label: PropTypes.string,
      subLabel: PropTypes.string,
      href: PropTypes.string,
      hasCourseAccess: PropTypes.bool,
    }),
  ),
  with_popover: PropTypes.objectOf(PropTypes.oneOfType([PropTypes.any])),
  image: PropTypes.string,
  onClickLink: PropTypes.func.isRequired,
};

MobileItem.defaultProps = {
  href: '/',
  description: '',
  icon: '',
  with_popover: {},
  image: '',
  subMenu: undefined,
};

export default MobileItem;
