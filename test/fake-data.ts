/** Made-up exports, laid out like the real ones: titles, dates, comments and totals included. */
export const EXPORTS: Record<string, string> = {
  'search-console/Queries.csv': `Top queries,Clicks,Impressions,CTR,Position
plumber leeds,12,"2,400",0.5%,6.2
test plumbing,80,120,66.67%,1.1
boiler repair leeds,9,640,1.41%,11.4
"blocked drain, leeds",4,300,1.33%,14.8
rare search,0,4,0%,12
`,
  'search-console/Pages.csv': `Top pages,Last 3 months Clicks,Previous 3 months Clicks,Last 3 months Impressions,Previous 3 months Impressions,Last 3 months CTR,Previous 3 months CTR,Last 3 months Position,Previous 3 months Position
https://example.com/,300,290,"5,000","4,900",6%,5.9%,5.1,5.2
https://example.com/boiler-repair,700,"1,200","9,000","11,000",7.8%,10.9%,9.8,7.1
https://example.com/tiny,1,4,20,30,5%,13%,9,9
`,
  'analytics.csv': `# ----------------------------------------
# Landing page
# Start date: 20260901
# End date: 20261130
# ----------------------------------------

Landing page,Sessions,Bounce rate,Key events,phone_call,form_submit
,1650,0.52,40,30,10
/,900,0.41,25,18,7
/drains,400,0.85,15,12,3
/boiler-repair,350,0.62,0,0,0
(not set),200,0.99,0,0,0
`,
  'ads.csv': `Search terms report
"1 September 2026 - 30 November 2026"
Search term,Match type,Added/Excluded,Campaign,Clicks,Impr.,CTR,Currency code,Cost,Conversions
emergency plumber,Broad match,None,Leeds,30,400,7.50%,GBP,120.50,3.00
emergency plumber,Phrase match,None,Leeds 2,20,200,10.00%,GBP,90.00,1.00
boiler repair leeds,Exact match,Added,Leeds,20,150,13.33%,GBP,80.00,1.00
plumber leeds,Exact match,Added,Leeds,15,100,15.00%,GBP,60.00,1.00
Total: Search terms, , , ,85,850,10.00%,GBP,350.50,6.00
`,
};
