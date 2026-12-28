using System;
using System.Collections.Generic;
using System.Globalization;

namespace Sona {
    public sealed partial class PlayerWindow {
        // Derive the regular lunar-month anchors from the installed .NET calendar.
        // The host and the UI exchange civil-day numbers, not instants in a timezone.
        static int MonthStart(ChineseLunisolarCalendar calendar,int year,int month,DateTime jan) {
            int leap=calendar.GetLeapMonth(year);
            if(leap>0 && leap<=month)month++;
            return (calendar.ToDateTime(year,month,1,0,0,0,0)-jan).Days;
        }
        string CalendarScript() {
            var calendar=new ChineseLunisolarCalendar();
            var starts=new Dictionary<string,int[]>();
            int min=calendar.GetYear(calendar.MinSupportedDateTime);
            int max=calendar.GetYear(calendar.MaxSupportedDateTime);
            for(int year=min+1;year<=max;year++) {
                var jan=new DateTime(year,1,1);
                starts[year.ToString(CultureInfo.InvariantCulture)]=new[] {
                    MonthStart(calendar,year,1,jan),
                    MonthStart(calendar,year,5,jan),
                    MonthStart(calendar,year,7,jan),
                    MonthStart(calendar,year,8,jan),
                    MonthStart(calendar,year-1,12,jan)
                };
            }
            return "window.sonaLunar="+json.Serialize(starts)+";";
        }
    }
}
