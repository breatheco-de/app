/* eslint-disable react/no-array-index-key */
/* eslint-disable react/destructuring-assignment */
import { Accordion, AccordionButton, AccordionIcon, AccordionItem, AccordionPanel, Image, Box, Button, Flex, Divider, Skeleton, SkeletonText } from '@chakra-ui/react';
import PropTypes from 'prop-types';
import useTranslation from 'next-translate/useTranslation';
import { useState, useMemo } from 'react';
import useStyle from '../hooks/useStyle';
import useSignup from '../hooks/useSignup';
import Text from './Text';
import Icon from './Icon';
import { parseQuerys } from '../utils/url';
import { getQueryString, slugToTitle } from '../utils';
import { usePersistentBySession } from '../hooks/usePersistent';
import { currenciesSymbols } from '../utils/variables';

export default function PricingCard({ item, courseData, isFetching, relatedSubscription, moneyBack, showPlanTitle, ...rest }) {
  const { t, lang } = useTranslation('signup');
  const { getPriceWithDiscount, state } = useSignup();
  const { selfAppliedCoupon } = state;
  const { fontColor, hexColor, featuredCard, featuredColor, backgroundColor6 } = useStyle();
  const [selectedFinancing, setSelectedFinancing] = useState({});
  const [accordionState, setAccordionState] = useState(false);
  const isBootcampOrCustomType = item?.planType && (item?.planType.toLowerCase() === 'bootcamp' || item?.planType.toLowerCase() === 'custom');
  const queryCoupon = getQueryString('coupon');
  const [coupon] = usePersistentBySession('coupon', []);

  const courseCoupon = item?.appliedCoupon
    || (selfAppliedCoupon?.plan === item?.plan_slug && selfAppliedCoupon);
  const currencySymbol = currenciesSymbols[item?.currency?.code] || '$';

  const priceProcessed = useMemo(() => getPriceWithDiscount(
    selectedFinancing?.price || item?.optionList?.[0]?.price || item.price,
    courseCoupon,
  ), [selectedFinancing, item, courseCoupon]);
  const discountApplied = priceProcessed?.originalPrice && priceProcessed.price !== priceProcessed.originalPrice;

  const premiumColor = () => (courseCoupon ? hexColor.green : hexColor.blueDefault);

  const utilProps = {
    custom: {
      color: item?.featured_card ? 'white' : hexColor.black,
      featured: item?.featured_card?.color || '',
      border: item?.featured_card?.color || hexColor.lightColor,
    },
    bootcamp: {
      color: hexColor.black,
      featured: '',
      border: hexColor.lightColor,
    },
    basic: {
      color: hexColor.black,
      featured: '',
      border: hexColor.lightColor,
    },
    premium: {
      color: 'white',
      featured: courseCoupon ? hexColor.green : hexColor.blueDefault,
      border: isFetching ? hexColor.lightColor : premiumColor(),
    },
  };

  const isOriginalPlan = item?.planType === 'original';
  const viewProps = item?.price > 0 && !isOriginalPlan
    ? utilProps.premium
    : (utilProps?.[item?.planType] || utilProps.basic);
  const color = viewProps?.color;
  const border = viewProps?.border;
  const featured = viewProps?.featured;
  const featuredInfo = item?.featured_info;
  const serviceItems = item?.service_items;
  const hookMessage = showPlanTitle && item?.plan_title ? item.plan_title : item?.title;
  const addedFeatures = item?.added_features;
  const headingDescription = item?.description;
  const existsOptionList = item?.optionList?.length > 1;
  const manyMonths = selectedFinancing?.how_many_months || item?.optionList?.[0]?.how_many_months;
  const isPayable = item?.price > 0;
  const useCompactPrice = !isOriginalPlan;
  const isTotallyFree = item?.type === 'FREE';
  const alreadyHaveIt = relatedSubscription?.plans?.[0]?.slug === item?.plan_slug;
  const buttonProps = {
    variant: item?.button?.variant || 'default',
    color: isOriginalPlan ? '#fff' : (item?.button?.color || '#fff'),
    background: isOriginalPlan ? hexColor.blueDefault : (item?.button?.background || hexColor.blueDefault),
    title: item?.button?.title || item?.button || t('pricing.premium-plan.button.title'),
  };

  const planHref = useMemo(() => {
    if (isBootcampOrCustomType) return item?.button_link || '';
    const langPath = lang === 'en' ? '' : `/${lang}`;
    const qs = parseQuerys({
      plan: selectedFinancing?.plan_slug || item?.plan_slug,
      plan_id: selectedFinancing?.plan_id || item?.plan_id,
      coupon: coupon || queryCoupon,
      cohort: courseData?.cohort?.id,
    });
    return `${langPath}/checkout${qs}`;
  }, [
    isBootcampOrCustomType,
    item?.button_link,
    item?.plan_slug,
    item?.plan_id,
    selectedFinancing,
    coupon,
    queryCoupon,
    courseData?.cohort?.id,
    lang,
  ]);

  const toggleAccordion = () => setAccordionState(!accordionState);
  const sortPriority = (a, b) => a.sort_priority - b.sort_priority;
  const getFeaturedItemView = (info) => {
    if (info?.service?.slug) {
      return {
        key: info.service.slug,
        title: info.service.title || slugToTitle(info.service.slug),
        description: info.features?.[0]?.description || '',
        hasDescription: info.features?.length > 0,
        iconUrl: info.service.icon_url,
        icon: info.service.icon,
        iconColor: info.service.icon_color,
        isHtmlDescription: true,
      };
    }

    if (info?.title || info?.description) {
      return {
        key: `${info.title || ''}-${info.description || ''}`,
        title: info.title || '',
        description: info.description || '',
        hasDescription: Boolean(info.description),
        icon: 'checked2',
        isPlanFeature: true,
        isHtmlDescription: false,
      };
    }

    return null;
  };

  function calculateCouponOnFinancing(price, discountValue, discountType) {
    if (typeof price !== 'number' || typeof discountValue !== 'number') {
      return price || 0;
    }

    const discountCalculators = {
      PERCENT_OFF: () => price - (price * discountValue),
      FIXED_PRICE: () => Math.max(price - discountValue, 0),
    };

    const discount = (discountCalculators[discountType]?.() || 0);

    return Math.round(discount * 100) / 100;
  }

  return (
    <Flex
      maxWidth="410px"
      flexDirection="column"
      borderRadius="11px"
      border="2px solid"
      borderColor={border}
      width="100%"
      background={featuredCard.background}
      height="fit-content"
      color={fontColor}
      position="relative"
      {...rest}
    >
      {discountApplied && (
        <Box position="absolute" right="20px" top="-20px">
          <Box
            borderRadius="55px"
            background={hexColor.green}
            padding="2px 8px"
            position="relative"
            zIndex="10"
          >
            <Box
              top="-9px"
              left="-37px"
              display="flex"
              justifyContent="center"
              flexDirection="column"
              alignItems="center"
              textAlign="center"
              width="44px"
              height="44px"
              fontSize="24px"
              position="absolute"
              borderRadius="41px"
              padding="10px"
              border="2px solid"
              borderColor="#03823E"
              background={hexColor.green}
            >
              🔥
            </Box>
            <Text fontSize="15px" color="#FFF">
              {t('discount', { discount: priceProcessed.discount })}
            </Text>
          </Box>
        </Box>
      )}
      <Flex
        height="auto"
        position="relative"
        padding="8px"
        paddingTop={discountApplied && '14px'}
        flexDirection="column"
        gridGap="16px"
        background={isFetching ? hexColor.lightColor : featured}
        borderRadius="8px 8px 0 0"
      >
        <Text fontSize="18px" lineHeight="21px" height="auto" fontWeight={700} color={color} textAlign="center">
          {hookMessage}
        </Text>
        <Box>
          {!isBootcampOrCustomType ? (
            <>
              {useCompactPrice ? (
                <Box display="flex" height="75px" alignItems="center" justifyContent="center" gridGap="4px">
                  {isFetching ? (
                    <Skeleton height="48px" width="10rem" borderRadius="4px" />
                  ) : (
                    <Flex gridGap="8px" alignItems="center">
                      <Box color={color} textAlign="center">
                        {existsOptionList || discountApplied
                          ? (
                            <>
                              {priceProcessed.originalPrice && (
                                <s style={{ fontSize: '16px' }}>
                                  {`${currencySymbol}${priceProcessed.originalPrice}`}
                                </s>
                              )}
                              <Text fontSize="64px" fontFamily="Space Grotesk Variable" fontWeight={700} lineHeight="70px">
                                {`${currencySymbol}${priceProcessed.price || item.price}`}
                              </Text>
                            </>
                          )
                          : (
                            <Text fontSize="64px" fontFamily="Space Grotesk Variable" fontWeight={700} lineHeight="70px">
                              {item?.price_text || item?.priceText}
                            </Text>
                          )}
                      </Box>
                      {existsOptionList && manyMonths > 1 && (
                        <Text size="36px" fontFamily="Space Grotesk Variable" color={color} letterSpacing="normal" fontWeight="700">
                          {`x ${manyMonths}`}
                        </Text>
                      )}
                    </Flex>
                  )}
                  {!isFetching && item?.discount_text && (
                    <Box color={color} fontFamily="Space Grotesk Variable" fontSize="20px" textDecoration="line-through" textAlign="center">
                      {item.discount_text}
                    </Box>
                  )}
                </Box>
              ) : (
                <>
                  {isFetching ? (
                    <Skeleton height="48px" margin="0.85rem auto 1.4rem auto" width="10rem" borderRadius="4px" />
                  ) : (
                    <Box
                      color={color}
                      width={(isPayable || !isTotallyFree) ? 'auto' : '80%'}
                      fontFamily="Space Grotesk Variable"
                      margin={isTotallyFree ? '2rem auto 2.5rem auto' : '0'}
                      fontSize={isPayable ? 'var(--heading-xl)' : '38px'}
                      fontWeight={700}
                      textAlign="center"
                    >
                      {isPayable && `${currencySymbol}${item?.price}`}
                      {isTotallyFree && item?.period_label}
                      {!isPayable && !isTotallyFree && item?.priceText}
                    </Box>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <Flex
                alignItems="center"
                justifyContent="center"
                flexDirection="column"
                margin={item?.planType.toLowerCase() === 'custom' ? '0.5rem 0 1rem 0' : '2rem 0 3rem 0'}
                gridGap="4px"
              >
                <Text
                  lineHeight="48px"
                  fontFamily="Space Grotesk Variable"
                  color={color}
                  fontSize="38px"
                  fontWeight={item?.planType.toLowerCase() === 'custom' ? 500 : 700}
                  textAlign="center"
                >
                  {item?.planType.toLowerCase() === 'custom' ? item.price : item.ask}
                </Text>
                {item?.planType.toLowerCase() === 'custom' && item.description && (
                  <Text
                    color={color}
                    fontSize="14px"
                    lineHeight="16.8px"
                    fontWeight="400"
                    fontFamily="Lato"
                    textAlign="center"
                  >
                    {headingDescription}
                  </Text>
                )}
              </Flex>
            </>
          )}
          {isFetching ? (
            <SkeletonText margin="8px auto 0 auto" width="6rem" pb="16px" noOfLines={1} spacing="4" />
          ) : (
            <>
              {!isBootcampOrCustomType && item?.title && !isTotallyFree && (
                <Text color={color} fontSize="14px" fontWeight={700} textAlign="center" padding="10px 0">
                  {selectedFinancing?.title || item?.period_label}
                </Text>
              )}
            </>
          )}

          {(!isBootcampOrCustomType && alreadyHaveIt) ? (
            <Text width="100%" textAlign="center" size="17px" fontWeight={700} padding="7.3px 24px">
              {t('pricing.already-have-plan')}
            </Text>
          ) : (
            <>
              <Button
                as="a"
                href={isFetching ? undefined : planHref}
                isLoading={isFetching}
                margin={isBootcampOrCustomType ? '16px auto auto' : '0 auto'}
                variant={buttonProps.variant}
                color={buttonProps.color}
                borderColor={buttonProps.borderColor}
                display="flex"
                gridGap="10px"
                background={buttonProps.background}
                fontSize="17px"
                width="100%"
                textAlign="center"
                padding="0 24px"
                _hover={{ textDecoration: 'none' }}
              >
                {!isOriginalPlan && !isBootcampOrCustomType && (
                  <Icon icon="graduationCap" color={buttonProps.color} width="24px" height="24px" />
                )}
                {buttonProps.title}
              </Button>
            </>
          )}
          {!isFetching && existsOptionList && !alreadyHaveIt && (
            <Accordion index={accordionState ? 0 : -1} allowMultiple>
              <AccordionItem variant="unstyled" border={0}>
                <h3>
                  <AccordionButton
                    width="100%"
                    border="1px solid"
                    mt="16px"
                    fontSize="17px"
                    padding="8px 0 8px 16px"
                    textAlign="center"
                    color={color}
                    onClick={toggleAccordion}
                    fontWeight={700}
                    height="40px"
                    borderRadius="3px"
                  >
                    <Box as="span" flex="1" textAlign="center">
                      {t('common:see-financing-options')}
                    </Box>
                    <Box borderLeft="1px solid" height="40px" padding="0 10px">
                      <AccordionIcon height="100%" />
                    </Box>
                  </AccordionButton>
                </h3>
                <AccordionPanel p={0} border={0}>
                  {item?.optionList.map(
                    (financing, i) => (
                      <Button
                        key={financing?.plan_id}
                        width="100%"
                        borderBottom={i === item.optionList.length - 1 ? '0' : '1px solid'}
                        borderColor={hexColor.borderColor}
                        background={featuredColor}
                        _hover={{ opacity: 0.9 }}
                        _active={{ opacity: 1 }}
                        fontSize="15px"
                        letterSpacing="0.05em"
                        textAlign="center"
                        fontWeight={500}
                        height="40px"
                        borderRadius={i === item.optionList.length - 1 ? '0 0 3px 3px' : '0'}
                        onClick={() => {
                          setSelectedFinancing(financing);
                          toggleAccordion();
                        }}
                      >
                        {`${currencySymbol}${calculateCouponOnFinancing(financing?.price, courseCoupon?.discount_value, courseCoupon?.discount_type)} / ${financing?.title}`}
                      </Button>
                    ),
                  )}
                </AccordionPanel>
              </AccordionItem>
              {courseCoupon?.discount_type === 'FIXED_PRICE' && selectedFinancing?.period === 'FINANCING' && (
                <Text textAlign="center" fontWeight="300" size="xs" marginTop="10px" color={color}>
                  {t('fixed-price-disclaimer')}
                </Text>
              )}
            </Accordion>
          )}
        </Box>
      </Flex>
      <Flex padding="16px" flexDirection="column">
        <Flex gridGap="8px" flexDirection="column">
          <Flex gap={2} alignItems="center">
            {serviceItems?.title_icon && (
              <Icon
                icon={serviceItems?.title_icon}
                fill={hexColor.blueDefault}
                color={serviceItems?.title_color || hexColor.blueDefault}
                margin="5px 0 0 0"
                width="30px"
                height="30px"
              />
            )}
            <Text color={serviceItems?.title_color || hexColor.fontColor2} size={serviceItems?.title_size || 'l'} fontWeight={700}>
              {serviceItems?.title}
            </Text>
          </Flex>
          {serviceItems?.items?.map((serviceItem) => (
            <Text key={serviceItem?.label} gap="5px" display="flex" alignItems="center" size="14px" width="100%">
              {serviceItem?.icon === null ? '' : <Icon icon="checked2" color={hexColor.blueDefault} width="15px" height="10px" />}
              {serviceItem?.label}
            </Text>
          ))}
        </Flex>
        <Divider margin="15px 0" border={`2px solid ${hexColor.lightColor}`} />
        <Flex display={{ base: 'none', md: 'flex' }} flexDirection="column" gridGap="16px" mt="16px">
          {isFetching ? Array.from({ length: 3 }).map((_, index) => {
            const randomWidth = Math.floor(Math.random() * 100) + 100;
            const randomTextLines = Math.floor(Math.random() * 4) + 1;
            return (
              <Flex flexDirection="column" gridGap="8px" mb={index !== 2 && '10px'}>
                <Skeleton key={index} height="10px" width={randomWidth} borderRadius="4px" />
                <SkeletonText key={index} margin="0 0 0 2rem" noOfLines={randomTextLines} />
              </Flex>
            );
          }) : (
            <>
              {featuredInfo?.sort(sortPriority)?.map((info) => {
                const featuredItem = getFeaturedItemView(info);
                if (!featuredItem) return null;

                return (
                  <Box key={featuredItem.key} display="flex" gridGap="8px">
                    {featuredItem.iconUrl
                      ? (
                        <Image
                          src={featuredItem.iconUrl}
                          width={16}
                          height={16}
                          style={{ objectFit: 'cover' }}
                          alt="Icon for service item"
                          margin="5px 0 0 0"
                        />
                      ) : (
                        <Icon
                          icon={featuredItem.icon}
                          fill={hexColor.blueDefault}
                          color={featuredItem.iconColor || hexColor.blueDefault}
                          width={featuredItem.isPlanFeature ? '20px' : '25px'}
                          height={featuredItem.isPlanFeature ? '16px' : '22px'}
                          margin="5px 0 0 0"
                        />
                      )}
                    <Box>
                      {featuredItem.title && (
                        <Text size="16px" fontWeight={700} textAlign="left">
                          {featuredItem.title}
                        </Text>
                      )}
                      {featuredItem.hasDescription && (
                        featuredItem.isHtmlDescription ? (
                          <Text
                            size="14px"
                            textAlign="left"
                            dangerouslySetInnerHTML={{ __html: featuredItem.description }}
                          />
                        ) : (
                          <Text size="14px" textAlign="left">
                            {featuredItem.description}
                          </Text>
                        )
                      )}
                    </Box>
                  </Box>
                );
              })}
            </>
          )}
        </Flex>

        <Accordion display={{ base: 'flex', md: 'none' }} allowMultiple flexDirection="column" gridGap="2px" mt="16px">
          {featuredInfo?.sort(sortPriority)?.map((info) => {
            const featuredItem = getFeaturedItemView(info);
            if (!featuredItem) return null;

            return (
              <AccordionItem key={`responsive-${featuredItem.key}`} display="flex" flexDirection="column" gridGap="2px" border={0}>
                <AccordionButton padding="8px 0">
                  <Box display="flex" gridGap="10px" flex="1" textAlign="left">
                    {featuredItem.iconUrl
                      ? (
                        <Image
                          src={featuredItem.iconUrl}
                          width={16}
                          height={16}
                          style={{ objectFit: 'cover' }}
                          alt="Icon for service item"
                          margin="5px 0 0 0"
                        />
                      ) : (
                        <Icon
                          icon={featuredItem.icon}
                          fill={hexColor.blueDefault}
                          color={featuredItem.iconColor || hexColor.blueDefault}
                          width={featuredItem.isPlanFeature ? '20px' : '25px'}
                          height={featuredItem.isPlanFeature ? '16px' : '22px'}
                          margin="5px 0 0 0"
                        />
                      )}
                    {featuredItem.title && (
                      <Text size="16px" fontWeight={700} textAlign="left">
                        {featuredItem.title}
                      </Text>
                    )}
                  </Box>
                  {featuredItem.hasDescription && (
                    <AccordionIcon />
                  )}
                </AccordionButton>
                {featuredItem.hasDescription && (
                  <AccordionPanel padding="0 24px 16px 24px">
                    {featuredItem.isHtmlDescription ? (
                      <Text
                        size="14px"
                        textAlign="left"
                        dangerouslySetInnerHTML={{ __html: featuredItem.description }}
                      />
                    ) : (
                      <Text size="14px" textAlign="left">
                        {featuredItem.description}
                      </Text>
                    )}
                  </AccordionPanel>
                )}
              </AccordionItem>
            );
          })}
        </Accordion>
      </Flex>
      {addedFeatures && (
        <Flex flexDirection="column" borderBottomRadius="11px" background={backgroundColor6} padding="16px" gap="16px">
          <Text size="18px" lineHeight="21.6px" fontWeight="400">{t('added-features-title')}</Text>
          <Flex direction="column" gap="8px">
            {addedFeatures.items?.map((addedFeatureItem) => (
              <Flex justifyContent="space-between" width="100%" alignItems="center">
                <Text fontSize="14px">{addedFeatureItem.label}</Text>
                <Text fontSize="14px">{addedFeatureItem.price}</Text>
              </Flex>
            ))}
          </Flex>
        </Flex>
      )}
    </Flex>
  );
}

PricingCard.propTypes = {
  item: PropTypes.objectOf(PropTypes.oneOfType([PropTypes.string, PropTypes.array, PropTypes.object])).isRequired,
  relatedSubscription: PropTypes.objectOf(PropTypes.oneOfType([PropTypes.string, PropTypes.array, PropTypes.object])),
  isFetching: PropTypes.bool,
  moneyBack: PropTypes.bool,
  showPlanTitle: PropTypes.bool,
  courseData: PropTypes.objectOf(PropTypes.oneOfType([PropTypes.string, PropTypes.array, PropTypes.object])),
};
PricingCard.defaultProps = {
  relatedSubscription: {},
  isFetching: false,
  moneyBack: false,
  showPlanTitle: false,
  courseData: {},
};
