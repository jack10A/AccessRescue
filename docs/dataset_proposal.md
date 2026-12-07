# Dataset proposal

Emy Bassem (231005873) and Jack Ashraf (231006166)

AccessRescue will estimate the prevalence of disability and affordability barriers for inclusive preparedness planning. We request approval to use CDC BRFSS as the primary dataset and add HHS emPOWER as contextual claims data. The two sources will be combined only at a consistent state-year grain.

| Official release | Actual data rows | Original fields | Observed date span |
|---|---:|---:|---|
| [CDC BRFSS 2022](https://www.cdc.gov/brfss/annual_data/2022/files/LLCP2022ASC.zip) | 445,132 | 326 | 2022-01-04 to 2023-02-21 |
| [CDC BRFSS 2023](https://www.cdc.gov/brfss/annual_data/2023/files/LLCP2023ASC.zip) | 433,323 | 345 | 2023-01-03 to 2024-03-05 |
| [HHS emPOWER 2022 state](https://empowerprogram.hhs.gov/2022_HHSemPOWERMapHistoricalDataset.xlsx) | 56 | 26 | January–December 2022 |
| [HHS emPOWER 2022 county](https://empowerprogram.hhs.gov/2022_HHSemPOWERMapHistoricalDataset.xlsx) | 3,228 | 29 | January–December 2022 |
| [HHS emPOWER 2022 zip](https://empowerprogram.hhs.gov/2022_HHSemPOWERMapHistoricalDataset.xlsx) | 31,919 | 30 | January–December 2022 |
| [HHS emPOWER 2023 state](https://empowerprogram.hhs.gov/2023_HHSemPOWERMapHistoricalDataset.xlsx) | 56 | 26 | January–December 2023 |
| [HHS emPOWER 2023 county](https://empowerprogram.hhs.gov/2023_HHSemPOWERMapHistoricalDataset.xlsx) | 3,228 | 29 | January–December 2023 |
| [HHS emPOWER 2023 zip](https://empowerprogram.hhs.gov/2023_HHSemPOWERMapHistoricalDataset.xlsx) | 31,919 | 30 | January–December 2023 |

BRFSS contains 878,455 genuine interview records before cleaning and alone meets the minimum.
The HHS workbook format expands to 844,872 monthly rows across state, county and ZIP levels.
Several interviews took place after the nominal survey release year. The release year defines annual comparisons.
Numerical columns include weight, height, BMI and survey weight. Categorical columns include age, income and reported difficulty. HHS county FIPS supports geographic clustering. Separate denominators are maintained.
