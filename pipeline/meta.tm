KPL/MK

CeyNova meta-kernel: Sun, Earth and Moon geometry in the MOON_ME frame
=======================================================================

Kernel set from docs/Part04_Pipeline.md and docs/Prerequisites.md section 2.
Kernels are downloaded into data/kernels/ and never committed.

USAGE: load with spiceypy.furnsh("pipeline/meta.tm") while the working
directory is the REPOSITORY ROOT. PATH_VALUES is relative to the working
directory, which keeps every path under SPICE's 80-character limit on kernel
pool string values. Do not change it to an absolute path.

Load order matters: leap seconds first, then text PCK, then frame kernels
(moon_de440_250416.tf defines MOON_PA and MOON_ME; moon_assoc_me.tf makes
MOON_ME the Moon's body-fixed frame), then the binary lunar orientation PCK
and the planetary SPK.

\begindata

   PATH_VALUES  = ( 'data/kernels' )
   PATH_SYMBOLS = ( 'K' )

   KERNELS_TO_LOAD = (
      '$K/naif0012.tls'
      '$K/pck00011.tpc'
      '$K/moon_de440_250416.tf'
      '$K/moon_assoc_me.tf'
      '$K/moon_pa_de440_200625.bpc'
      '$K/de440s.bsp'
   )

\begintext

End of meta-kernel.
