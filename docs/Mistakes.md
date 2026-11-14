# Common Engineering Mistakes to Avoid

**Project:** CeyNova — Lunar Landing Site Navigator
**NASA Space Apps Challenge 2026**

| Common mistake                                                      | Why it's wrong                                                    | Better approach                                                    |
| ------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------ |
| Using Earth's solar-declination equations directly                  | They're formulated for terrestrial rotation and orbital geometry. | Use lunar ephemerides and local coordinate transforms.             |
| Applying Earth's atmospheric air-mass model                         | The Moon lacks Earth's substantial atmosphere.                    | Use a lunar-appropriate solar irradiance model.                    |
| Treating positive Sun elevation as guaranteed sunlight              | Terrain may obscure the Sun.                                      | Explicitly distinguish geometric and terrain-aware visibility.     |
| Using average lunar illumination maps as date-specific forecasts    | Long-term averages do not define exact events at a selected time. | Compute date-specific visibility.                                  |
| Applying terrestrial NOCT equations on the Moon                     | The thermal boundary conditions differ substantially.             | Use a simplified declared model or lunar thermal analysis.         |
| Calling Earth visibility guaranteed communication                   | A complete link depends on more than geometry.                    | Report geometric communication opportunities.                      |
| Treating a resource model as landing safety                         | Landing safety involves additional physical hazards.              | Report operational constraints, not certified landing feasibility. |
| Combining coordinate frames without conversion                      | Produces physically incorrect geometry.                           | Specify frames and transform consistently.                         |
| Presenting assumed values as NASA measurements                      | Misrepresents the scientific foundation.                          | Separate NASA data, derived results, and hypothetical assumptions. |
| Building a beautiful 3D simulator before verifying the calculations | Creates a visually convincing but potentially inaccurate product. | Validate the scientific engine first.                              |
