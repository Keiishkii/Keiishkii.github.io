---
layout: post
title: Drawing the Background
permalink: /Posts/DrawingTheBackground
description: "The picture behind every page of this site is a graph, and it started out as a butterfly."
image: /Assets/Images/Dev%20Log/Drawing%20The%20Background.webp
image_alt: "A glowing, symmetrical shape made of thousands of dots, with tall spikes above and folded wings below"
tags: [Maths, Java, WebGL, Shaders]
styles:
  - /Code/CSS/Pages/Dev%20Log.css
scripts:
  - /Code/Javascript/Parametric%20Renderer.js
---

The picture behind every page of this site is a graph I made in 2015, by breaking a butterfly.

I first started properly getting into programming in 2015, with Java. 
While I had had previous experience programming in C# from school, it hadn't really clicked for me until then.

It was my college's computer science course that introduced me to the language, primarily with exercises trying to replicate databases or e-commerce interactions.
However, in one lesson, we were shown something special, the JFrame. 
Looking back at this as a more experienced developer this wasn't particularly exciting, but for a new programmer, being able to draw your own graphics to the screen opened up enormous possibilities.

I was also taking my Maths A-Level at the time, and one thing that had always caused me trouble was visualising the outputs of parametric functions.
Using the new powers the JFrame offered me, I had a go at writing my very first completely original program. A function grapher.

The function grapher wasn't particularly fancy in any way. I didn't have any inputs, let alone a way to parse equations from plain text.
Instead, the X and Y equations relative to T would be hard coded inside the draw pixel functions. 
This was then called hundreds of thousands of times from within an enormous for loop, something like:

```java
for (double t = -100; t < 100; t += 0.001)
{
    drawPixel(x(t), y(t));
}
```

This little exercise in bridging my curiosities in maths and programming demonstrated something to me.
Programming doesn't just have to be about e-commerce or databases, but it can also be something beautiful.
I played around with changing the colour of the pixels and the shapes of the graph generating incredible patterns, until I finally plugged in the equations for the famous butterfly curve.

<figure class="page_figure is_small">
    <img src="/Assets/Images/Dev%20Log/Butterfly%20Curve.webp" alt="A thin white line that loops around into the shape of a butterfly" width="888" height="767" loading="lazy">
    <figcaption>The butterfly curve, discovered by Temple H. Fay in 1989</figcaption>
</figure>

I thought it looked cool, but as with most things when you are still learning, I wanted to see how I could break it.
I made a seemingly insignificant change, feeding the Y component's equation into the input of Tan. 
Suddenly the graph exploded off to infinity.

With a few more modifications, now lost to time, I eventually ended up with the graph you see in the background of this website.
That image was created in 2015, and has been following my journey as a developer ever since.

Both my developer experience and the tools used to write code have changed a lot since back then, but the outputs of these functions will always remain the same.
Below is a function grapher. You can have a go at modifying the equations to see what kinds of shapes can be produced.

I've thrown together some examples and tried to match the equation I used back in 2015, but I can only get it 'close enough' to be recognisable.

{% include parametric-renderer.html %}
