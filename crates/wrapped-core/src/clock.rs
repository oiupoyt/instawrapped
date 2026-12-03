//! Conversion from UTC timestamps to the user's local calendar.

use chrono::{Datelike, Days, NaiveDate, TimeZone, Timelike};
use chrono_tz::Tz;

use crate::model::Ms;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Local {
    pub date: NaiveDate,
    pub hour: u8,
    /// Monday = 0.
    pub weekday: u8,
    pub minute_of_day: u16,
}

#[derive(Debug, Clone, Copy)]
pub struct Clock {
    tz: Tz,
}

impl Clock {
    /// `name` is an IANA zone such as `Asia/Kolkata`.
    pub fn new(name: &str) -> Result<Self, String> {
        name.parse::<Tz>()
            .map(|tz| Self { tz })
            .map_err(|_| format!("unknown time zone: {name}"))
    }

    pub fn name(&self) -> &'static str {
        self.tz.name()
    }

    pub fn local(&self, ms: Ms) -> Option<Local> {
        let dt = self.tz.timestamp_millis_opt(ms).single()?;
        Some(Local {
            date: dt.date_naive(),
            hour: dt.hour() as u8,
            weekday: dt.weekday().num_days_from_monday() as u8,
            minute_of_day: (dt.hour() * 60 + dt.minute()) as u16,
        })
    }

    pub fn date(&self, ms: Ms) -> Option<NaiveDate> {
        self.local(ms).map(|l| l.date)
    }

    /// First instant of `date` in this zone, as UTC ms. Zones that skip
    /// midnight for DST start the day at the first valid local time.
    pub fn start_of_day(&self, date: NaiveDate) -> Ms {
        let mut t = date.and_hms_opt(0, 0, 0).expect("midnight is valid");
        for _ in 0..4 {
            if let Some(dt) = self.tz.from_local_datetime(&t).earliest() {
                return dt.timestamp_millis();
            }
            t += chrono::Duration::minutes(30);
        }
        self.tz.from_utc_datetime(&t).timestamp_millis()
    }

    /// `[start, end]` inclusive local dates as a half-open UTC ms range.
    pub fn range_ms(&self, start: NaiveDate, end: NaiveDate) -> (Ms, Ms) {
        let next = end.checked_add_days(Days::new(1)).unwrap_or(end);
        (self.start_of_day(start), self.start_of_day(next))
    }

    pub fn format(&self, ms: Ms) -> Option<String> {
        let dt = self.tz.timestamp_millis_opt(ms).single()?;
        Some(dt.format("%Y-%m-%dT%H:%M").to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kolkata_offset_moves_the_day() {
        let c = Clock::new("Asia/Kolkata").unwrap();
        // 2024-12-31T20:00Z is 2025-01-01 01:30 IST.
        let l = c.local(1_735_675_200_000).unwrap();
        assert_eq!(l.date, NaiveDate::from_ymd_opt(2025, 1, 1).unwrap());
        assert_eq!(l.hour, 1);
        assert_eq!(l.minute_of_day, 90);
    }

    #[test]
    fn range_covers_whole_local_days() {
        let c = Clock::new("Asia/Kolkata").unwrap();
        let d = NaiveDate::from_ymd_opt(2025, 1, 1).unwrap();
        let (lo, hi) = c.range_ms(d, d);
        assert_eq!(hi - lo, 86_400_000);
        assert_eq!(lo, 1_735_669_800_000); // 2024-12-31T18:30Z
    }

    #[test]
    fn rejects_unknown_zone() {
        assert!(Clock::new("Mars/Olympus").is_err());
    }
}
