# Misuse

Written by Misuse.mjs: what each module does when it is used wrongly. Every case runs in a process of its own on the raw module, with a memory of 1024 bytes (memory-allocator adds buffers of its own). Its twin is the same script with the correct call and must come out clean. Nothing is timed. Node v26.8.2.

Misuse is the caller's mistake; a row is not a defect by itself.

| Module | Package | Version |
|---|---|---|
| thi.ng | @thi.ng/malloc | 6.1.155 |
| PlayCanvas | playcanvas | 2.25.0 |
| memory-allocator | memory-allocator | 0.2.0 |
| humanwhocodes | @humanwhocodes/memory | 0.2.0 |
| lite-tlsf | @zakkster/lite-tlsf | 1.0.1 |
| HalfFit | @zakkster/lite-tlsf | 1.0.1, with the three edits of HalfFit.mjs |

| File | sha256 |
|---|---|
| Misuse.mjs | 2126b94d9db96d10fe4fe30b2ed3dcb52126121eaa10b1540451734cb9790fcb |
| HalfFit.mjs | d69b87680b42a571e1103081153897adb687b03c647c6e8d397d12a1cc1d6a91 |
| ../Tlsf.js | 680a3c0053ab98cc3785df20c79d481e55e3da5b89345d394f64f16f2bda4f43 |

## The answers

| Case | thi.ng | PlayCanvas | memory-allocator | humanwhocodes | lite-tlsf | HalfFit |
|---|---|---|---|---|---|---|
| double free, between two live blocks | detected (returns false) | corrupts | ends the process | detected (throws) | detected (throws) | detected (throws) |
| double free, next to free space | detected (returns false) | hangs | ends the process | detected (throws) | detected (throws) | detected (throws) |
| old handle, its space handed out again | frees someone else | frees someone else | ends the process | frees someone else | detected (throws) | detected (throws) |
| another instance's handle, a: matches a live block; the receiver used next | frees someone else | frees someone else | n/a | frees someone else | frees someone else | frees someone else |
| the same; the handle's own instance used next | frees someone else | frees someone else | n/a | frees someone else | frees someone else | frees someone else |
| another instance's handle, b: matches nothing | detected (returns false) | n/a | n/a | detected (throws) | detected (throws) | detected (throws) |
| a handle inside a block (+ 8) | detected (returns false) | n/a | n/a | detected (throws) | n/a | n/a |
| size NaN | accepted wrongly, then hangs | accepted wrongly | accepted wrongly | accepted wrongly | detected (throws) | detected (throws) |
| size 0 | refused | accepted, no damage | accepted, no damage | accepted wrongly | detected (throws) | detected (throws) |
| size 2^31 | accepted wrongly | refused | accepted, no damage | refused | detected (throws) | detected (throws) |
| write of 16 bytes (238) past the end | corrupts | corrupts | corrupts | corrupts | corrupts | corrupts |

## What was seen

| Case | Module | Answer | Twin | Seen |
|---|---|---|---|---|
| double free, between two live blocks | thi.ng | detected (returns false) | clean | follow-up: clean |
| double free, between two live blocks | PlayCanvas | corrupts | clean | follow-up: two new blocks share a place (round 0, request of 48) |
| double free, between two live blocks | memory-allocator | ends the process | clean | exit 1, TypeError: Cannot read properties of null (reading 'left'); the call itself returned; follow-up: clean |
| double free, between two live blocks | humanwhocodes | detected (throws) | clean | Error: Cannot free memory that's not in use.; follow-up: clean |
| double free, between two live blocks | lite-tlsf | detected (throws) | clean | RangeError: [lite-tlsf] free: not a live handle: 259; follow-up: clean |
| double free, between two live blocks | HalfFit | detected (throws) | clean | RangeError: [lite-tlsf] free: not a live handle: 259; follow-up: clean |
| double free, next to free space | thi.ng | detected (returns false) | clean | follow-up: clean |
| double free, next to free space | PlayCanvas | hangs | clean | follow-up: hangs at round 0, request of 1000 |
| double free, next to free space | memory-allocator | ends the process | clean | exit 1, TypeError: Cannot read properties of null (reading 'left'); the call itself returned; follow-up: clean |
| double free, next to free space | humanwhocodes | detected (throws) | clean | Error: Cannot free memory that's not in use.; follow-up: clean |
| double free, next to free space | lite-tlsf | detected (throws) | clean | RangeError: [lite-tlsf] free: not a live handle: 259; follow-up: clean |
| double free, next to free space | HalfFit | detected (throws) | clean | RangeError: [lite-tlsf] free: not a live handle: 259; follow-up: clean |
| old handle, its space handed out again | thi.ng | frees someone else | clean | follow-up: the place of live block X was handed out again (round 0, request of 48) |
| old handle, its space handed out again | PlayCanvas | frees someone else | clean | follow-up: the place of live block X was handed out again (round 0, request of 48) |
| old handle, its space handed out again | memory-allocator | ends the process | clean | exit 1, TypeError: Cannot read properties of null (reading 'left'); the call itself returned; follow-up: clean |
| old handle, its space handed out again | humanwhocodes | frees someone else | clean | follow-up: the place of live block X was handed out again (round 0, request of 48) |
| old handle, its space handed out again | lite-tlsf | detected (throws) | clean | RangeError: [lite-tlsf] free: not a live handle: 259; follow-up: clean |
| old handle, its space handed out again | HalfFit | detected (throws) | clean | RangeError: [lite-tlsf] free: not a live handle: 259; follow-up: clean |
| another instance's handle, a: matches a live block; the receiver used next | thi.ng | frees someone else | clean | follow-up: the place of live block V was handed out again (round 0, request of 48); the second instance: clean |
| another instance's handle, a: matches a live block; the receiver used next | PlayCanvas | frees someone else | clean | follow-up: the place of live block V was handed out again (round 0, request of 48); the second instance: clean |
| another instance's handle, a: matches a live block; the receiver used next | memory-allocator | n/a | - | free is a method of the block, no instance takes a handle |
| another instance's handle, a: matches a live block; the receiver used next | humanwhocodes | frees someone else | clean | follow-up: the place of live block V was handed out again (round 0, request of 48); the second instance: clean |
| another instance's handle, a: matches a live block; the receiver used next | lite-tlsf | frees someone else | clean | follow-up: the place of live block V was handed out again (round 0, request of 48); the second instance: clean |
| another instance's handle, a: matches a live block; the receiver used next | HalfFit | frees someone else | clean | follow-up: the place of live block V was handed out again (round 0, request of 48); the second instance: clean |
| the same; the handle's own instance used next | thi.ng | frees someone else | clean | follow-up: clean; the second instance: the place of live block V was handed out again (round 0, request of 48) |
| the same; the handle's own instance used next | PlayCanvas | frees someone else | clean | follow-up: two new blocks share a place (round 2, request of 100); the second instance: the place of live block V was handed out again (round 0, request of 48) |
| the same; the handle's own instance used next | memory-allocator | n/a | - | free is a method of the block, no instance takes a handle |
| the same; the handle's own instance used next | humanwhocodes | frees someone else | clean | follow-up: clean; the second instance: the place of live block V was handed out again (round 0, request of 48) |
| the same; the handle's own instance used next | lite-tlsf | frees someone else | clean | follow-up: clean; the second instance: the place of live block V was handed out again (round 0, request of 48) |
| the same; the handle's own instance used next | HalfFit | frees someone else | clean | follow-up: clean; the second instance: the place of live block V was handed out again (round 0, request of 48) |
| another instance's handle, b: matches nothing | thi.ng | detected (returns false) | clean | follow-up: clean; the second instance: clean |
| another instance's handle, b: matches nothing | PlayCanvas | n/a | - | the handle is an object, no value to match; see a |
| another instance's handle, b: matches nothing | memory-allocator | n/a | - | free is a method of the block, no instance takes a handle |
| another instance's handle, b: matches nothing | humanwhocodes | detected (throws) | clean | Error: Address 80 is not the start of a memory block.; follow-up: clean; the second instance: clean |
| another instance's handle, b: matches nothing | lite-tlsf | detected (throws) | clean | RangeError: [lite-tlsf] free: not a live handle: 262; follow-up: clean; the second instance: clean |
| another instance's handle, b: matches nothing | HalfFit | detected (throws) | clean | RangeError: [lite-tlsf] free: not a live handle: 262; follow-up: clean; the second instance: clean |
| a handle inside a block (+ 8) | thi.ng | detected (returns false) | clean | follow-up: clean |
| a handle inside a block (+ 8) | PlayCanvas | n/a | - | the handle is an object, there is none inside a block |
| a handle inside a block (+ 8) | memory-allocator | n/a | - | the handle is an object, there is none inside a block |
| a handle inside a block (+ 8) | humanwhocodes | detected (throws) | clean | Error: Address 64 is not the start of a memory block.; follow-up: clean |
| a handle inside a block (+ 8) | lite-tlsf | n/a | - | the handle is a number but no place: + 8 names another handle, live or not |
| a handle inside a block (+ 8) | HalfFit | n/a | - | the handle is a number but no place: + 8 names another handle, live or not |
| size NaN | thi.ng | accepted wrongly, then hangs | clean | follow-up: hangs at round 1, free of live block W |
| size NaN | PlayCanvas | accepted wrongly | clean | address 144 in a memory of 1024; every request refused while it is held, still so after its free |
| size NaN | memory-allocator | accepted wrongly | clean | address 144 in a memory of 1024; follow-up: clean |
| size NaN | humanwhocodes | accepted wrongly | clean | address 160 in a memory of 1024; every request refused while it is held, served again after its free |
| size NaN | lite-tlsf | detected (throws) | clean | RangeError: [lite-tlsf] alloc: size must be a whole number from 1 to 1073741823, got NaN; follow-up: clean |
| size NaN | HalfFit | detected (throws) | clean | RangeError: [lite-tlsf] alloc: size must be a whole number from 1 to 1073741823, got NaN; follow-up: clean |
| size 0 | thi.ng | refused | clean | follow-up: clean |
| size 0 | PlayCanvas | accepted, no damage | clean | address 144 in a memory of 1024; follow-up: clean |
| size 0 | memory-allocator | accepted, no damage | clean | address 144 in a memory of 1024; follow-up: clean |
| size 0 | humanwhocodes | accepted wrongly | clean | address 160 in a memory of 1024; every request refused while it is held, served again after its free |
| size 0 | lite-tlsf | detected (throws) | clean | RangeError: [lite-tlsf] alloc: size must be a whole number from 1 to 1073741823, got 0; follow-up: clean |
| size 0 | HalfFit | detected (throws) | clean | RangeError: [lite-tlsf] alloc: size must be a whole number from 1 to 1073741823, got 0; follow-up: clean |
| size 2^31 | thi.ng | accepted wrongly | clean | address 208 in a memory of 1024; every request refused while it is held, served again after its free |
| size 2^31 | PlayCanvas | refused | clean | follow-up: clean |
| size 2^31 | memory-allocator | accepted, no damage | clean | address 0 in a memory of 2147483648; follow-up: clean |
| size 2^31 | humanwhocodes | refused | clean | follow-up: clean |
| size 2^31 | lite-tlsf | detected (throws) | clean | RangeError: [lite-tlsf] alloc: size must be a whole number from 1 to 1073741823, got 2147483648; follow-up: clean |
| size 2^31 | HalfFit | detected (throws) | clean | RangeError: [lite-tlsf] alloc: size must be a whole number from 1 to 1073741823, got 2147483648; follow-up: clean |
| write of 16 bytes (238) past the end | thi.ng | corrupts | clean | 8 payload bytes of the next block and 8 bytes of bookkeeping changed, nobody notices; follow-up: free of live block W failed (round 1, free of live block W) |
| write of 16 bytes (238) past the end | PlayCanvas | corrupts | clean | 16 payload bytes of the next block and 0 bytes of bookkeeping changed, nobody notices; follow-up: clean |
| write of 16 bytes (238) past the end | memory-allocator | corrupts | clean | 16 payload bytes of the next block and 0 bytes of bookkeeping changed, nobody notices; follow-up: clean |
| write of 16 bytes (238) past the end | humanwhocodes | corrupts | clean | 12 payload bytes of the next block and 4 bytes of bookkeeping changed, nobody notices; follow-up: the place of live block N was handed out again (round 0, request of 48) |
| write of 16 bytes (238) past the end | lite-tlsf | corrupts | clean | 16 payload bytes of the next block and 0 bytes of bookkeeping changed, nobody notices; follow-up: clean |
| write of 16 bytes (238) past the end | HalfFit | corrupts | clean | 16 payload bytes of the next block and 0 bytes of bookkeeping changed, nobody notices; follow-up: clean |

thi.ng accepting 2^31 is reported as https://codeberg.org/thi.ng/umbrella/issues/409.
