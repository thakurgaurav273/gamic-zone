/**
 * Utility for handling dates in India Standard Time (IST)
 * and Business Day logic.
 */

/**
 * Gets the current date/time in IST.
 * Note: JavaScript Dates are always UTC internally, but this returns a date
 * aligned to the business day boundaries in IST.
 */
export const getISTDate = (baseDate: Date = new Date()): Date => {
    // IST is UTC + 5:30
    const istOffset = 5.5 * 60 * 60 * 1000;
    return new Date(baseDate.getTime() + istOffset);
};

/**
 * Gets the start of the "Business Day" in UTC.
 * A business day starts at 4:00 AM IST.
 * 
 * If it's Jan 25th 01:42 AM IST (Jan 24th 20:12 UTC):
 * - It's still the "business day" of Jan 24th.
 * - The start of this business day was Jan 24th 04:00 AM IST.
 */
export const getStartOfBusinessDay = (baseDate: Date = new Date()): Date => {
    // 1. Get current time in IST
    const istNow = new Date(baseDate.getTime() + (5.5 * 60 * 60 * 1000));

    const businessDayStartHour = 4;

    // 2. Create a date for "today" at 4 AM IST
    const startOfTodayBusiness = new Date(istNow);
    startOfTodayBusiness.setUTCHours(businessDayStartHour, 0, 0, 0);

    // 3. If current IST time is before 4 AM, the business day started "yesterday"
    if (istNow.getUTCHours() < businessDayStartHour) {
        startOfTodayBusiness.setUTCDate(startOfTodayBusiness.getUTCDate() - 1);
    }

    // 4. Convert back to UTC
    // startOfTodayBusiness is currently "IST hours but in a Date object"
    // To get the real UTC date: real_utc = ist_time - 5.5h
    return new Date(startOfTodayBusiness.getTime() - (5.5 * 60 * 60 * 1000));
};

/**
 * Format a duration in minutes to a readable string
 */
export const formatDuration = (minutes: number): string => {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (h === 0) return `${m}m`;
    if (m === 0) return `${h}h`;
    return `${h}h ${m}m`;
};
