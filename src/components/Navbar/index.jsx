import {
  Box, Flex, IconButton, Avatar, Stack, Collapse, useColorModeValue,
  useDisclosure, useColorMode, Popover, PopoverTrigger,
  PopoverContent, PopoverArrow, Button, Divider,
  useBreakpointValue, Image,
} from '@chakra-ui/react';
import NextLink from 'next/link';
import {
  useState, memo, useEffect, useMemo,
} from 'react';
import useTranslation from 'next-translate/useTranslation';
import { useRouter } from 'next/router';
import PropTypes from 'prop-types';
import { es, enUS } from 'date-fns/locale';
import { formatDistanceStrict } from 'date-fns';
import NextChakraLink from '../NextChakraLink';
import Icon from '../Icon';
import DesktopNavItem from './DesktopNavItem';
import MobileNav from './MobileNav';
import useCohortHandler from '../../hooks/useCohortHandler';
import useSession from '../../hooks/useSession';
import Heading from '../Heading';
import useAuth from '../../hooks/useAuth';
import LanguageSelector from '../LanguageSelector';
import { setStorageItem } from '../../utils';
import { WHITE_LABEL_ACADEMY } from '../../utils/variables';
import axios from '../../axios';
import bc from '../../services/breathecode';
import logoData from '../../../public/logo.json';
import { parseQuerys } from '../../utils/url';
import useStyle from '../../hooks/useStyle';
import useSubscriptions from '../../hooks/useSubscriptions';
import useWhiteLabel from '../../hooks/useWhiteLabel';
import LiveWorkshopBadge from '../LiveWorkshopBadge';
import {
  buildWhiteLabelDynamicCoursesNavItem,
  buildWhiteLabelPublicPortalNavItem,
} from '../../utils/publicPortalNav';

function Navbar({ translations, pageProps }) {
  const { location, isLoadingLocation } = useSession();
  const { isAuthenticated, isLoading, user, logout, cohorts } = useAuth();
  const [navbarItems, setNavbarItems] = useState([]);
  const [mktCourses, setMktCourses] = useState([]);
  const { state } = useCohortHandler();
  const { cohortSession } = state;
  const { allSubscriptions } = useSubscriptions();
  const accessibleCohortIds = useMemo(() => {
    const ids = new Set((cohorts || []).map((cohort) => cohort?.id).filter(Boolean));

    (allSubscriptions || []).forEach((subscription) => {
      const cancelledButValid = subscription?.status === 'CANCELLED' && (
        (subscription.valid_until && new Date(subscription.valid_until) > new Date())
        || (subscription.next_payment_at && new Date(subscription.next_payment_at) > new Date())
      );
      const canJoin = subscription?.status === 'ACTIVE'
        || subscription?.status === 'FULLY_PAID'
        || cancelledButValid;

      if (!canJoin) return;

      (subscription?.selected_cohort_set?.cohorts || []).forEach((cohort) => {
        if (cohort?.id) ids.add(cohort.id);
      });
    });

    return ids;
  }, [cohorts, allSubscriptions]);
  const {
    showMarketingNavigation,
    showDynamicCourses,
    isWhiteLabelFeatureEnabled,
    isWhiteLabel,
  } = useWhiteLabel();
  const canShowEvents = isWhiteLabelFeatureEnabled('allow_events');
  const canShowPublicPortal = isWhiteLabelFeatureEnabled('public_portal.enabled');
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);

  const { t } = useTranslation('navbar');
  const router = useRouter();
  const { isOpen, onToggle } = useDisclosure();
  const { toggleColorMode } = useColorMode();
  const fontColor = useColorModeValue('black', 'gray.200');
  const isMobile = useBreakpointValue({ base: true, lg: false });
  const { hexColor, colorMode, reverseColorMode, borderColor, borderColor2, navbarBackground } = useStyle();

  const existsCohortWithoutAvailableAsSaas = cohorts?.some((c) => c?.available_as_saas === false);
  const existsPaidSubscription = allSubscriptions?.some((sb) => (
    sb?.has_paid_invoice || sb?.invoices?.some((invoice) => Number(invoice.amount) > 0)
  ));
  const hasPaidSubscription = existsCohortWithoutAvailableAsSaas || existsPaidSubscription;
  const disableLangSwitcher = pageProps?.disableLangSwitcher || false;
  const { locale } = router;

  const imageFilter = useColorModeValue('none', 'brightness(0) invert(1)');

  const whiteLabelitems = t('white-label-version-items', {}, { returnObjects: true });
  const preDefinedItems = t('items', {}, { returnObjects: true });

  axios.defaults.headers.common['Accept-Language'] = locale;

  const parsedDateJoined = user?.date_joined || new Date();

  const locales = {
    en: enUS,
    es,
  };

  const formattedDateJoined = formatDistanceStrict(
    new Date(parsedDateJoined),
    new Date(),
    { addSuffix: true, locale: locales[locale] },
  );

  const handleGetStartedButton = (e) => {
    e.preventDefault();

    if (isWhiteLabel) {
      const callbackParam = router.query?.callback;
      const callbackValue = Array.isArray(callbackParam) ? callbackParam[0] : callbackParam;

      if (callbackValue) {
        try {
          const decodedCallback = decodeURIComponent(callbackValue);
          if (decodedCallback) {
            window.location.href = decodedCallback;
          }
        } catch (err) {
          console.error('Invalid callback query param:', err);
        }
        return;
      }

      window.location.href = `https://4geeks.com/${locale}/payment-component`;
      return;
    }

    const enrollButton = document.getElementById('bootcamp-enroll-button');

    if (enrollButton) {
      enrollButton.click();
    } else {
      window.location.href = `/${locale}/pricing${parseQuerys({ internal_cta_placement: 'navbar-get-started' }, false)}`;
    }
  };

  const getStartedButtonLabel = (() => {
    if (!isWhiteLabel) return t('get-started');

    const callbackParam = router.query?.callback;
    const callbackValue = Array.isArray(callbackParam) ? callbackParam[0] : callbackParam;
    const hasCallback = typeof callbackValue === 'string' && callbackValue.trim().length > 0;

    const decodeLabel = (param) => {
      const raw = Array.isArray(param) ? param[0] : param;
      if (typeof raw !== 'string' || raw.trim().length === 0) return null;
      try {
        return decodeURIComponent(raw);
      } catch (err) {
        return raw;
      }
    };

    const labelEn = decodeLabel(router.query?.callback_label_en);
    const labelEs = decodeLabel(router.query?.callback_label_es);
    const localeLabel = locale === 'es' ? labelEs : labelEn;

    if (localeLabel) return localeLabel;

    return hasCallback ? t('check-program') : t('check-programs');
  })();

  const fetchMktCourses = async () => {
    try {
      const mktQueryString = {
        featured: true,
        academy: WHITE_LABEL_ACADEMY,
        country_code: location?.countryShort,
      };
      const response = await bc.marketing(mktQueryString).courses();

      const filterByTranslations = response?.data?.filter((item) => {
        if (!item?.course_translation?.title) {
          console.warn(`Course ${item?.slug} has no translation title`);
          return false;
        }
        if (item?.visibility === 'UNLISTED') {
          return false;
        }
        return true;
      });

      const coursesStruct = filterByTranslations?.map((item) => ({
        ...item,
        slug: item?.slug,
        label: item?.course_translation?.title,
        href: `/${locale}/bootcamp/${item?.slug}`,
        icon: item?.icon_url,
      }));

      setMktCourses(coursesStruct || []);
    } catch (error) {
      console.error(`Error fetching mkt courses: ${error}`);
      setMktCourses([]);
    }
  };

  useEffect(() => {
    if (!isLoadingLocation) {
      fetchMktCourses();
    }
  }, [locale, isLoadingLocation]);

  useEffect(() => {
    if (isWhiteLabel) {
      const eventsItem = preDefinedItems.find((item) => item.id === 'live');
      const bootcampsItem = preDefinedItems.find((item) => item.id === 'bootcamps');
      let learnNavItem = null;
      if (showDynamicCourses) {
        learnNavItem = buildWhiteLabelDynamicCoursesNavItem(
          bootcampsItem,
          isWhiteLabelFeatureEnabled,
        );
      } else if (canShowPublicPortal) {
        learnNavItem = buildWhiteLabelPublicPortalNavItem(
          bootcampsItem,
          isWhiteLabelFeatureEnabled,
        );
      }
      const filteredItems = whiteLabelitems.filter((item) => {
        if (item.type === 'marketing') {
          return showMarketingNavigation;
        }
        return item.id !== 'bootcamps';
      });
      const itemsWithEvents = canShowEvents && eventsItem
        ? [...filteredItems, eventsItem]
        : filteredItems;
      const itemsWithLearn = learnNavItem
        ? [...itemsWithEvents, learnNavItem]
        : itemsWithEvents;
      setNavbarItems(itemsWithLearn);
    } else if (!isLoading && user?.id) {
      setNavbarItems(preDefinedItems.filter((item) => (item.disabled !== true && item.hide_on_auth !== true)));
    } else {
      setNavbarItems(preDefinedItems.filter((item) => item.disabled !== true));
    }
  }, [user, cohorts, isLoading, cohortSession, mktCourses, router.locale, location, showMarketingNavigation, showDynamicCourses, canShowEvents, canShowPublicPortal, isWhiteLabel]);

  const closeSettings = () => {
    setIsPopoverOpen(false);
  };

  const userImg = user?.profile?.avatar_url || user?.github?.avatar_url;

  const getName = () => {
    if (user?.first_name) {
      return `${user.first_name} ${user.last_name}`;
    }
    return user?.github?.name;
  };

  if (pageProps?.previewMode) return null;

  let logoHref = '/';
  if (isAuthenticated) {
    logoHref = '/choose-program';
  } else if (pageProps?.existsWhiteLabel) {
    logoHref = '/login';
  }

  const prepareMenuData = (item, coursesArray) => {
    if (item.id !== 'bootcamps' || !Array.isArray(item.mainMenu)) return item;
    const selfPacedIndex = item.mainMenu.findIndex((sub) => sub.id === 'self-paced-options');
    if (selfPacedIndex === -1 || !Array.isArray(item.mainMenu[selfPacedIndex]?.subMenu)) return item;

    const coursesWithAccess = coursesArray.map((course) => ({
      ...course,
      hasCourseAccess: Boolean(course?.cohort?.id && accessibleCohortIds.has(course.cohort.id)),
    }));

    const newMainMenu = item.mainMenu.map((menuItem, index) => {
      if (index === selfPacedIndex) {
        return {
          ...menuItem,
          subMenu: [
            ...coursesWithAccess,
            ...menuItem.subMenu,
          ],
        };
      }
      return menuItem;
    });

    return {
      ...item,
      mainMenu: newMainMenu,
    };
  };

  const allItems = navbarItems?.length > 0
    ? navbarItems
    : preDefinedItems.filter((item) => item.disabled !== true);

  const privateItems = allItems?.filter((item) => (isAuthenticated ? item.private : false)) || [];
  const publicItems = allItems?.filter((item) => !item.private) || [];
  const baseNavbarItems = [...privateItems, ...publicItems]
    .map((item) => prepareMenuData(item, mktCourses));

  // Alejandro pidió dejar este item "Learn" estático (cursos fijos en navbar.json, sin backend)
  // porque esta página va de salida. Solo se muestra si no existe ya el "Learn" de white label.
  const learnStaticItem = t('learn-static-item', {}, { returnObjects: true });
  const hasLearnItem = baseNavbarItems.some((item) => item.id === 'bootcamps');
  const allNavbarItems = (!hasLearnItem && learnStaticItem?.id
    ? [...baseNavbarItems, learnStaticItem]
    : baseNavbarItems
  ).sort((a, b) => a.position - b.position);

  return (
    <>
      {/* Overlay oscuro para mobile, siempre montado para permitir el fade */}
      <Box
        display={{ base: 'block', lg: 'none' }}
        position="fixed"
        left={0}
        width="100vw"
        height="100vh"
        bg="rgba(0,0,0,0.5)"
        zIndex={10}
        onClick={onToggle}
        opacity={isOpen ? 1 : 0}
        transition="opacity 0.3s ease"
        pointerEvents={isOpen ? 'auto' : 'none'}
      />
      <Box position="relative" zIndex={100}>
        <Flex
          transition="all .2s ease"
          bg={useColorModeValue('white', 'gray.800')}
          color={useColorModeValue('gray.600', 'white')}
          height="7vh"
          py={{ base: '8px' }}
          px={{ base: 4 }}
          borderBottom={1}
          borderStyle="solid"
          borderColor={isOpen ? borderColor : useColorModeValue('gray.200', 'gray.900')}
          justifyContent="space-between"
          gridGap={{ base: '10px', md: '2rem' }}
          align="center"
        >
          <Flex
            ml={{ base: -2 }}
            display={{ base: 'flex', lg: 'none' }}
            // gridGap="12px"
            className="here-2"
          >
            <IconButton
              onClick={onToggle}
              _hover={{
                background: navbarBackground,
              }}
              _active={{
                background: navbarBackground,
              }}
              background={navbarBackground}
              color={colorMode === 'light' ? 'black' : 'white'}
              icon={
                isOpen ? (
                  <Icon icon="close2" width="22px" height="22px" />
                ) : (
                  <Icon icon="hamburger2" width="22px" height="22px" />
                )
              }
              variant="default"
              height="auto"
              aria-label="Toggle Navigation"
            />
            <NextLink href={logoHref} style={{ minWidth: '105px', alignSelf: 'center', display: 'flex' }}>
              {pageProps?.existsWhiteLabel && logoData?.logo_url ? (
                <Image
                  src={logoData.logo_url}
                  width={105}
                  height={35}
                  style={{
                    maxHeight: '35px',
                    minHeight: '35px',
                    objectFit: 'contain',
                    filter: imageFilter,
                  }}
                  alt={logoData?.name ? `${logoData.name} logo` : '4Geeks logo'}
                />
              ) : <Icon icon="4Geeks-logo" secondColor={hexColor.black} width="95px" height="35px" />}
            </NextLink>
            <LiveWorkshopBadge />
          </Flex>

          <Flex
            display={{ base: 'none', lg: 'flex' }}
            justify={{ base: 'center', xl: 'start' }}
          >
            <NextLink href={logoHref} style={{ alignSelf: 'center', display: 'flex' }}>
              {pageProps?.existsWhiteLabel && logoData?.logo_url ? (
                <Image
                  src={logoData.logo_url}
                  width={105}
                  height={35}
                  style={{
                    maxHeight: '50px',
                    minHeight: '50px',
                    objectFit: 'contain',
                    filter: imageFilter,
                  }}
                  alt={logoData?.name ? `${logoData.name} logo` : '4Geeks logo'}
                />
              ) : <Icon icon="4GeeksIcon" secondColor={hexColor.black} width="90px" height="35px" />}
            </NextLink>

            <LiveWorkshopBadge />

            <Flex display="flex" ml={10}>
              <Stack className="hideOverflowX__" direction="row" width="auto" spacing={4} alignItems="center">
                {!isMobile && allNavbarItems.map((item) => (
                  <DesktopNavItem key={item.label} item={item} />
                ))}
              </Stack>
            </Flex>
          </Flex>

          <Stack justify="flex-end" alignItems="center" direction="row" gridGap="14px">
            <Flex display="flex" gridGap={{ base: '10px', md: '18px' }}>
              {disableLangSwitcher !== true && (
                <LanguageSelector display="block" translations={translations} minWidth="unset" />
              )}
              <IconButton
                style={{
                  margin: 0,
                  minWidth: 'unset',
                }}
                display="flex"
                height="auto"
                _hover={{
                  background: navbarBackground,
                }}
                _active={{
                  background: navbarBackground,
                }}
                aria-label={`Toggle ${reverseColorMode} mode`}
                background={navbarBackground}
                onClick={() => {
                  toggleColorMode();
                }}
                icon={
                  colorMode === 'light' ? (
                    <Icon icon="light" id="light-button-desktop" width="25px" height="23px" color="black" />
                  ) : (
                    <Icon icon="dark" id="dark-button-desktop" width="20px" height="20px" />
                  )
                }
              />
            </Flex>
            <Box display={{ base: 'none', lg: 'inherit' }} height="35px" style={{ margin: 0 }}>
              <Divider orientation="vertical" borderColor={hexColor.fontColor3} opacity={0.5} />
            </Box>
            {hasPaidSubscription && (
              <Box display={{ base: 'none', md: 'flex' }} alignItems="center" height="100%" zIndex={10}>
                <Icon icon="crown" width="20px" height="26px" color="" />
              </Box>
            )}
            {isAuthenticated || isLoading ? (
              <Popover
                id="Avatar-Hover"
                isOpen={isPopoverOpen}
                onClose={closeSettings}
                placement="bottom-start"
              >
                <PopoverTrigger>
                  <Button
                    bg="rgba(0,0,0,0)"
                    alignSelf="center"
                    width="20px"
                    aria-label="User Profile"
                    minWidth="20px"
                    maxWidth="20px"
                    height="30px"
                    borderRadius="30px"
                    onClick={() => setIsPopoverOpen(!isPopoverOpen)}
                    title="Profile"
                    position="relative"
                    style={{ margin: 0 }}
                  >
                    <Avatar
                      width="30px"
                      marginY="auto"
                      height="30px"
                      src={userImg}
                    />
                  </Button>
                </PopoverTrigger>

                <PopoverContent
                  border={0}
                  boxShadow="2xl !important"
                  rounded="md"
                  width={{ base: '100%', md: 'auto' }}
                  minW={{ base: 'auto', md: 'md' }}
                  maxW={{ base: '340px', sm: 'auto' }}
                >
                  <PopoverArrow />

                  {/* Container Section */}
                  <Box p="1rem 1.5rem 0 1.5rem">
                    <Stack flexDirection="row" gridGap="10px" pb="15px">
                      <Avatar
                        width="62px"
                        marginY="auto"
                        height="62px"
                        src={userImg}
                      />
                      <Flex flexDirection="column" alignItems="flex-start" gridGap="6px">
                        <Heading as="p" size="20px" fontWeight="700">
                          {getName() || ''}
                        </Heading>
                        {user?.date_joined && (
                          <Heading as="p" size="16px" maxWidth="300px" textTransform="initial" fontWeight="400">
                            {t('member-since', { date: formattedDateJoined })}
                          </Heading>
                        )}
                      </Flex>
                    </Stack>

                    <Flex
                      borderTop={2}
                      borderStyle="solid"
                      borderColor={borderColor2}
                      alignItems="center"
                      padding="1rem 0rem"
                    >
                      <NextChakraLink
                        href="/profile/info"
                        fontWeight="400"
                        color={fontColor}
                        fontSize="14px"
                        textDecoration="none"
                        _hover={{
                          textDecoration: 'none',
                        }}
                        letterSpacing="0.05em"
                      >
                        {t('my-profile')}
                      </NextChakraLink>
                    </Flex>
                    <Flex
                      borderTop={2}
                      borderStyle="solid"
                      borderColor={borderColor2}
                      alignItems="center"
                      padding="1rem 0rem"
                    >
                      <Box
                        as="button"
                        cursor="pointer"
                        width="auto"
                        display="flex"
                        gridGap="10px"
                        onClick={() => {
                          setIsPopoverOpen(false);
                          setTimeout(() => {
                            logout();
                          }, 150);
                        }}
                        title={t('logout')}
                      >
                        <Icon icon="logout" width="20px" height="20px" />
                        <Box
                          fontWeight="700"
                          color="blue.400"
                          as="span"
                          fontSize="14px"
                        >
                          {t('logout')}
                        </Box>
                      </Box>
                    </Flex>
                  </Box>
                </PopoverContent>
              </Popover>
            ) : (
              <Box display="flex" gridGap="24px" style={{ margin: 0 }} alignItems="center">
                <NextChakraLink
                  display={{ base: 'none', md: 'block' }}
                  href="/login"
                  fontWeight="700"
                  fontSize="14px"
                  padding="12px 0"
                  lineHeight="22px"
                  onClick={() => setStorageItem('redirect', router?.asPath)}
                  _hover={{
                    textDecoration: 'none',
                  }}
                  letterSpacing="0.05em"
                >
                  {t('login')}
                </NextChakraLink>
                <Button
                  variant="default"
                  onClick={handleGetStartedButton}
                >
                  {getStartedButtonLabel}
                </Button>
              </Box>
            )}
          </Stack>
        </Flex>

        <Collapse display={{ lg: 'block' }} in={isOpen} animateOpacity>
          <MobileNav
            navbarItems={allNavbarItems}
            translations={translations}
            onClickLink={onToggle}
          />
        </Collapse>
      </Box>
    </>
  );
}

Navbar.propTypes = {
  translations: PropTypes.oneOfType([PropTypes.objectOf(PropTypes.any), PropTypes.arrayOf(PropTypes.any)]),
  pageProps: PropTypes.objectOf(PropTypes.oneOfType([PropTypes.object, PropTypes.string, PropTypes.array, PropTypes.bool])),
};
Navbar.defaultProps = {
  translations: undefined,
  pageProps: undefined,
};

export default memo(Navbar);
