# 037 A steady 60 fps (milestone 37)

The owner's target, set on 2026-12-13: the 3D view holds a steady 60 fps on the owner's laptop (Intel Core Ultra 7 155U,
integrated graphics, 1920 by 1200 at 60 Hz), the hardware R3D-29 is measured on. Measured that day: the simulation's
worker is almost idle even in the 200-unit brawl (a tick takes under 1 ms), so the frame time is the main thread's
drawing work and the graphics chip's, which share the chip's small power budget. This milestone lowers both without
changing how the game looks or plays, and PERF-2 now gives up a little sharpness as soon as frames miss 60 rather than
only below 50. A rewrite of the simulation in another language was considered and rejected: it would not move the frame
rate.

- **PERF-8**: A unit's or building's model parts that never move against the part they hang from keep the local placement they were built with; each frame only the model's root, its animated parts and the leg links an animated leg poses are recomposed. Every drawn part and muzzle ends each frame exactly where recomposing every part would put it, and a part thrown loose by a death moves freely again.
- **PERF-9**: What never moves is never recomposed: the instanced batches and their shadow stand-ins, the scattered plants and stones, the ground, cliffs, water and fog of war, and the pools of ground marks and rings. The view's per-frame lookups (the units by id, the planted units, the buildings by id) are kept between frames and refilled rather than built anew, and a docked or targeted building is found by its id rather than by searching every building.
- **PERF-10**: Fewer draw calls for the same picture. Scorch marks, acid puddles and shockwave rings are each one instanced draw for their whole pool, every mark keeping its own place, colour and fading opacity, and a faded mark is no longer drawn. Scattered plants and stones are grouped in chunks of 32 tiles a side (not 16). The hidden stand-ins that compile every shader program before play are drawn only while programs compile, not every frame.
- **PERF-11**: Sounds from the simulation's events start at most two in a frame; the others wait their turn in order and start a frame or two later. A queue of more than eight lets its oldest go, as they would only sound late. Interface sounds and acknowledgements are not queued.
