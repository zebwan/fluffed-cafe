/*!
 * physics.js — FluffedPhysics
 *
 * Dependency-free port of two Framer code components used on cafe-moka.framer.website:
 *   - "Gravity" pills  (function Vr in Gravity.DvqZVngn.mjs)       -> FluffedPhysics.pills()
 *   - image emitter    (function Je in script_main.D7snnNNn.mjs)   -> FluffedPhysics.emitter()
 *
 * Both originals run on matter-js 0.19.0 (bundled in fd63fKfvW.BEEYzKY7.mjs). The subset of
 * matter-js they touch is transcribed below, line for line, so the physics is the same code
 * with the same constants. matter-js is (c) Liam Brummitt and contributors, MIT License.
 *
 *   FluffedPhysics.pills(containerEl, opts)   -> { destroy() }
 *   FluffedPhysics.emitter(containerEl, opts) -> { destroy() }
 *
 * opts use the Framer prop names. Missing props fall back to the components' own defaults.
 */
(function () {
  'use strict';

  var win = window;
  var raf = win.requestAnimationFrame
    ? function (cb) { return win.requestAnimationFrame(cb); }
    : function (cb) { return win.setTimeout(function () { cb(Common.now()); }, 1000 / 60); };
  var caf = win.cancelAnimationFrame
    ? function (id) { win.cancelAnimationFrame(id); }
    : function (id) { win.clearTimeout(id); };

  /* ======================================================================================
   * matter-js 0.19.0 subset
   * ==================================================================================== */

  // ---- Common -----------------------------------------------------------------------------
  var Common = {
    _baseDelta: 1000 / 60,
    _nextId: 0
  };

  Common.extend = function (obj, deep) {
    var argsStart, deepClone;
    if (typeof deep === 'boolean') { argsStart = 2; deepClone = deep; }
    else { argsStart = 1; deepClone = true; }
    for (var i = argsStart; i < arguments.length; i++) {
      var source = arguments[i];
      if (source) {
        for (var prop in source) {
          if (deepClone && source[prop] && source[prop].constructor === Object &&
              (!obj[prop] || obj[prop].constructor === Object)) {
            obj[prop] = obj[prop] || {};
            Common.extend(obj[prop], deepClone, source[prop]);
          } else {
            obj[prop] = source[prop];
          }
        }
      }
    }
    return obj;
  };

  Common.clone = function (obj, deep) { return Common.extend({}, deep, obj); };

  Common.values = function (obj) {
    var values = [], keys = Object.keys(obj);
    for (var i = 0; i < keys.length; i++) values.push(obj[keys[i]]);
    return values;
  };

  Common.isElement = function (obj) {
    return typeof HTMLElement !== 'undefined' ? obj instanceof HTMLElement : !!(obj && obj.nodeType && obj.nodeName);
  };

  Common.clamp = function (value, min, max) {
    if (value < min) return min;
    if (value > max) return max;
    return value;
  };

  Common.now = function () {
    if (win.performance && win.performance.now) return win.performance.now();
    return Date.now();
  };

  Common.nextId = function () { return Common._nextId++; };

  Common.indexOf = function (haystack, needle) { return haystack.indexOf(needle); };

  // ---- Vector -----------------------------------------------------------------------------
  var Vector = {};

  Vector.create = function (x, y) { return { x: x || 0, y: y || 0 }; };
  Vector.clone = function (vector) { return { x: vector.x, y: vector.y }; };
  Vector.magnitude = function (vector) { return Math.sqrt((vector.x * vector.x) + (vector.y * vector.y)); };

  Vector.rotate = function (vector, angle, output) {
    var cos = Math.cos(angle), sin = Math.sin(angle);
    if (!output) output = {};
    var x = vector.x * cos - vector.y * sin;
    output.y = vector.x * sin + vector.y * cos;
    output.x = x;
    return output;
  };

  Vector.rotateAbout = function (vector, angle, point, output) {
    var cos = Math.cos(angle), sin = Math.sin(angle);
    if (!output) output = {};
    var x = point.x + ((vector.x - point.x) * cos - (vector.y - point.y) * sin);
    output.y = point.y + ((vector.x - point.x) * sin + (vector.y - point.y) * cos);
    output.x = x;
    return output;
  };

  Vector.normalise = function (vector) {
    var magnitude = Vector.magnitude(vector);
    if (magnitude === 0) return { x: 0, y: 0 };
    return { x: vector.x / magnitude, y: vector.y / magnitude };
  };

  Vector.dot = function (vectorA, vectorB) { return (vectorA.x * vectorB.x) + (vectorA.y * vectorB.y); };
  Vector.cross = function (vectorA, vectorB) { return (vectorA.x * vectorB.y) - (vectorA.y * vectorB.x); };

  Vector.add = function (vectorA, vectorB, output) {
    if (!output) output = {};
    output.x = vectorA.x + vectorB.x;
    output.y = vectorA.y + vectorB.y;
    return output;
  };

  Vector.sub = function (vectorA, vectorB, output) {
    if (!output) output = {};
    output.x = vectorA.x - vectorB.x;
    output.y = vectorA.y - vectorB.y;
    return output;
  };

  Vector.mult = function (vector, scalar) { return { x: vector.x * scalar, y: vector.y * scalar }; };
  Vector.div = function (vector, scalar) { return { x: vector.x / scalar, y: vector.y / scalar }; };

  // ---- Bounds -----------------------------------------------------------------------------
  var Bounds = {};

  Bounds.create = function (vertices) {
    var bounds = { min: { x: 0, y: 0 }, max: { x: 0, y: 0 } };
    if (vertices) Bounds.update(bounds, vertices);
    return bounds;
  };

  Bounds.update = function (bounds, vertices, velocity) {
    bounds.min.x = Infinity;
    bounds.max.x = -Infinity;
    bounds.min.y = Infinity;
    bounds.max.y = -Infinity;
    for (var i = 0; i < vertices.length; i++) {
      var vertex = vertices[i];
      if (vertex.x > bounds.max.x) bounds.max.x = vertex.x;
      if (vertex.x < bounds.min.x) bounds.min.x = vertex.x;
      if (vertex.y > bounds.max.y) bounds.max.y = vertex.y;
      if (vertex.y < bounds.min.y) bounds.min.y = vertex.y;
    }
    if (velocity) {
      if (velocity.x > 0) bounds.max.x += velocity.x; else bounds.min.x += velocity.x;
      if (velocity.y > 0) bounds.max.y += velocity.y; else bounds.min.y += velocity.y;
    }
  };

  Bounds.contains = function (bounds, point) {
    return point.x >= bounds.min.x && point.x <= bounds.max.x &&
      point.y >= bounds.min.y && point.y <= bounds.max.y;
  };

  // ---- Vertices ---------------------------------------------------------------------------
  var Vertices = {};

  Vertices.create = function (points, body) {
    var vertices = [];
    for (var i = 0; i < points.length; i++) {
      var point = points[i];
      vertices.push({ x: point.x, y: point.y, index: i, body: body, isInternal: false });
    }
    return vertices;
  };

  Vertices.fromPath = function (path, body) {
    var pathPattern = /L?\s*([-\d.e]+)[\s,]*([-\d.e]+)*/ig, points = [];
    path.replace(pathPattern, function (match, x, y) {
      points.push({ x: parseFloat(x), y: parseFloat(y) });
    });
    return Vertices.create(points, body);
  };

  Vertices.centre = function (vertices) {
    var area = Vertices.area(vertices, true), centre = { x: 0, y: 0 }, cross, temp, j;
    for (var i = 0; i < vertices.length; i++) {
      j = (i + 1) % vertices.length;
      cross = Vector.cross(vertices[i], vertices[j]);
      temp = Vector.mult(Vector.add(vertices[i], vertices[j]), cross);
      centre = Vector.add(centre, temp);
    }
    return Vector.div(centre, 6 * area);
  };

  Vertices.area = function (vertices, signed) {
    var area = 0, j = vertices.length - 1;
    for (var i = 0; i < vertices.length; i++) {
      area += (vertices[j].x - vertices[i].x) * (vertices[j].y + vertices[i].y);
      j = i;
    }
    if (signed) return area / 2;
    return Math.abs(area) / 2;
  };

  Vertices.inertia = function (vertices, mass) {
    var numerator = 0, denominator = 0, v = vertices, cross, j;
    for (var n = 0; n < v.length; n++) {
      j = (n + 1) % v.length;
      cross = Math.abs(Vector.cross(v[j], v[n]));
      numerator += cross * (Vector.dot(v[j], v[j]) + Vector.dot(v[j], v[n]) + Vector.dot(v[n], v[n]));
      denominator += cross;
    }
    return (mass / 6) * (numerator / denominator);
  };

  Vertices.translate = function (vertices, vector, scalar) {
    scalar = typeof scalar !== 'undefined' ? scalar : 1;
    var verticesLength = vertices.length, translateX = vector.x * scalar, translateY = vector.y * scalar, i;
    for (i = 0; i < verticesLength; i++) {
      vertices[i].x += translateX;
      vertices[i].y += translateY;
    }
    return vertices;
  };

  Vertices.rotate = function (vertices, angle, point) {
    if (angle === 0) return;
    var cos = Math.cos(angle), sin = Math.sin(angle), pointX = point.x, pointY = point.y,
      verticesLength = vertices.length, vertex, dx, dy, i;
    for (i = 0; i < verticesLength; i++) {
      vertex = vertices[i];
      dx = vertex.x - pointX;
      dy = vertex.y - pointY;
      vertex.x = pointX + (dx * cos - dy * sin);
      vertex.y = pointY + (dx * sin + dy * cos);
    }
    return vertices;
  };

  Vertices.contains = function (vertices, point) {
    var pointX = point.x, pointY = point.y, verticesLength = vertices.length,
      vertex = vertices[verticesLength - 1], nextVertex;
    for (var i = 0; i < verticesLength; i++) {
      nextVertex = vertices[i];
      if ((pointX - vertex.x) * (nextVertex.y - vertex.y) + (pointY - vertex.y) * (vertex.x - nextVertex.x) > 0) return false;
      vertex = nextVertex;
    }
    return true;
  };

  Vertices.chamfer = function (vertices, radius, quality, qualityMin, qualityMax) {
    if (typeof radius === 'number') radius = [radius];
    else radius = radius || [8];
    quality = (typeof quality !== 'undefined') ? quality : -1;
    qualityMin = qualityMin || 2;
    qualityMax = qualityMax || 14;
    var newVertices = [];
    for (var i = 0; i < vertices.length; i++) {
      var prevVertex = vertices[i - 1 >= 0 ? i - 1 : vertices.length - 1],
        vertex = vertices[i],
        nextVertex = vertices[(i + 1) % vertices.length],
        currentRadius = radius[i < radius.length ? i : radius.length - 1];
      if (currentRadius === 0) { newVertices.push(vertex); continue; }
      var prevNormal = Vector.normalise({ x: vertex.y - prevVertex.y, y: prevVertex.x - vertex.x });
      var nextNormal = Vector.normalise({ x: nextVertex.y - vertex.y, y: vertex.x - nextVertex.x });
      var diagonalRadius = Math.sqrt(2 * Math.pow(currentRadius, 2)),
        radiusVector = Vector.mult(Common.clone(prevNormal), currentRadius),
        midNormal = Vector.normalise(Vector.mult(Vector.add(prevNormal, nextNormal), 0.5)),
        scaledVertex = Vector.sub(vertex, Vector.mult(midNormal, diagonalRadius));
      var precision = quality;
      if (quality === -1) precision = Math.pow(currentRadius, 0.32) * 1.75;
      precision = Common.clamp(precision, qualityMin, qualityMax);
      if (precision % 2 === 1) precision += 1;
      var alpha = Math.acos(Vector.dot(prevNormal, nextNormal)), theta = alpha / precision;
      for (var j = 0; j < precision; j++) newVertices.push(Vector.add(Vector.rotate(radiusVector, theta * j), scaledVertex));
    }
    return newVertices;
  };

  // ---- Axes -------------------------------------------------------------------------------
  var Axes = {};

  Axes.fromVertices = function (vertices) {
    var axes = {};
    for (var i = 0; i < vertices.length; i++) {
      var j = (i + 1) % vertices.length,
        normal = Vector.normalise({ x: vertices[j].y - vertices[i].y, y: vertices[i].x - vertices[j].x }),
        gradient = (normal.y === 0) ? Infinity : (normal.x / normal.y);
      gradient = gradient.toFixed(3).toString();
      axes[gradient] = normal;
    }
    return Common.values(axes);
  };

  Axes.rotate = function (axes, angle) {
    if (angle === 0) return;
    var cos = Math.cos(angle), sin = Math.sin(angle);
    for (var i = 0; i < axes.length; i++) {
      var axis = axes[i], xx = axis.x * cos - axis.y * sin;
      axis.y = axis.x * sin + axis.y * cos;
      axis.x = xx;
    }
  };

  // ---- Events -----------------------------------------------------------------------------
  var Events = {};

  Events.on = function (object, eventNames, callback) {
    var names = eventNames.split(' '), name;
    for (var i = 0; i < names.length; i++) {
      name = names[i];
      object.events = object.events || {};
      object.events[name] = object.events[name] || [];
      object.events[name].push(callback);
    }
    return callback;
  };

  Events.trigger = function (object, eventNames, event) {
    var names, name, callbacks, eventClone, events = object.events;
    if (events && Object.keys(events).length > 0) {
      if (!event) event = {};
      names = eventNames.split(' ');
      for (var i = 0; i < names.length; i++) {
        name = names[i];
        callbacks = events[name];
        if (callbacks) {
          eventClone = Common.clone(event, false);
          eventClone.name = name;
          eventClone.source = object;
          for (var j = 0; j < callbacks.length; j++) callbacks[j].apply(object, [eventClone]);
        }
      }
    }
  };

  // ---- Sleeping (only set(); engines here never enable sleeping) ---------------------------
  var Sleeping = {};

  Sleeping.set = function (body, isSleeping) {
    if (isSleeping) {
      body.isSleeping = true;
      body.sleepCounter = body.sleepThreshold;
      body.positionImpulse.x = 0;
      body.positionImpulse.y = 0;
      body.positionPrev.x = body.position.x;
      body.positionPrev.y = body.position.y;
      body.anglePrev = body.angle;
      body.speed = 0;
      body.angularSpeed = 0;
      body.motion = 0;
    } else {
      body.isSleeping = false;
      body.sleepCounter = 0;
    }
  };

  // ---- Body -------------------------------------------------------------------------------
  var Body = {
    _timeCorrection: true,
    _inertiaScale: 4,
    _baseDelta: 1000 / 60
  };

  Body.create = function (options) {
    var defaults = {
      id: Common.nextId(),
      type: 'body',
      label: 'Body',
      parts: [],
      plugin: {},
      angle: 0,
      vertices: Vertices.fromPath('L 0 0 L 40 0 L 40 40 L 0 40'),
      position: { x: 0, y: 0 },
      force: { x: 0, y: 0 },
      torque: 0,
      positionImpulse: { x: 0, y: 0 },
      constraintImpulse: { x: 0, y: 0, angle: 0 },
      totalContacts: 0,
      speed: 0,
      angularSpeed: 0,
      velocity: { x: 0, y: 0 },
      angularVelocity: 0,
      isSensor: false,
      isStatic: false,
      isSleeping: false,
      motion: 0,
      sleepThreshold: 60,
      density: 0.001,
      restitution: 0,
      friction: 0.1,
      frictionStatic: 0.5,
      frictionAir: 0.01,
      collisionFilter: { category: 0x0001, mask: 0xFFFFFFFF, group: 0 },
      slop: 0.05,
      timeScale: 1,
      render: {
        visible: true,
        opacity: 1,
        strokeStyle: null,
        fillStyle: null,
        lineWidth: null,
        sprite: { xScale: 1, yScale: 1, xOffset: 0, yOffset: 0 }
      },
      events: null,
      bounds: null,
      chamfer: null,
      circleRadius: 0,
      positionPrev: null,
      anglePrev: 0,
      parent: null,
      axes: null,
      area: 0,
      mass: 0,
      inertia: 0,
      deltaTime: 1000 / 60,
      _original: null
    };
    var body = Common.extend(defaults, options);
    _initProperties(body, options);
    return body;
  };

  var _initProperties = function (body, options) {
    options = options || {};
    // the object literal is evaluated before any setter runs (order matters for static bodies)
    Body.set(body, {
      bounds: body.bounds || Bounds.create(body.vertices),
      positionPrev: body.positionPrev || Vector.clone(body.position),
      anglePrev: body.anglePrev || body.angle,
      vertices: body.vertices,
      parts: body.parts || [body],
      isStatic: body.isStatic,
      isSleeping: body.isSleeping,
      parent: body.parent || body
    });
    Vertices.rotate(body.vertices, body.angle, body.position);
    Axes.rotate(body.axes, body.angle);
    Bounds.update(body.bounds, body.vertices, body.velocity);
    Body.set(body, {
      axes: options.axes || body.axes,
      area: options.area || body.area,
      mass: options.mass || body.mass,
      inertia: options.inertia || body.inertia
    });
    body.render.sprite.xOffset += -(body.bounds.min.x - body.position.x) / (body.bounds.max.x - body.bounds.min.x);
    body.render.sprite.yOffset += -(body.bounds.min.y - body.position.y) / (body.bounds.max.y - body.bounds.min.y);
  };

  Body.set = function (body, settings, value) {
    var property;
    if (typeof settings === 'string') {
      property = settings;
      settings = {};
      settings[property] = value;
    }
    for (property in settings) {
      if (!Object.prototype.hasOwnProperty.call(settings, property)) continue;
      value = settings[property];
      switch (property) {
        case 'isStatic': Body.setStatic(body, value); break;
        case 'isSleeping': Sleeping.set(body, value); break;
        case 'mass': Body.setMass(body, value); break;
        case 'inertia': Body.setInertia(body, value); break;
        case 'vertices': Body.setVertices(body, value); break;
        case 'velocity': Body.setVelocity(body, value); break;
        case 'angularVelocity': Body.setAngularVelocity(body, value); break;
        case 'parts': Body.setParts(body, value); break;
        default: body[property] = value;
      }
    }
  };

  Body.setStatic = function (body, isStatic) {
    for (var i = 0; i < body.parts.length; i++) {
      var part = body.parts[i];
      part.isStatic = isStatic;
      if (isStatic) {
        part._original = {
          restitution: part.restitution,
          friction: part.friction,
          mass: part.mass,
          inertia: part.inertia,
          density: part.density,
          inverseMass: part.inverseMass,
          inverseInertia: part.inverseInertia
        };
        part.restitution = 0;
        part.friction = 1;
        part.mass = part.inertia = part.density = Infinity;
        part.inverseMass = part.inverseInertia = 0;
        part.positionPrev.x = part.position.x;
        part.positionPrev.y = part.position.y;
        part.anglePrev = part.angle;
        part.angularVelocity = 0;
        part.speed = 0;
        part.angularSpeed = 0;
        part.motion = 0;
      } else if (part._original) {
        part.restitution = part._original.restitution;
        part.friction = part._original.friction;
        part.mass = part._original.mass;
        part.inertia = part._original.inertia;
        part.density = part._original.density;
        part.inverseMass = part._original.inverseMass;
        part.inverseInertia = part._original.inverseInertia;
        part._original = null;
      }
    }
  };

  Body.setMass = function (body, mass) {
    var moment = body.inertia / (body.mass / 6);
    body.inertia = moment * (mass / 6);
    body.inverseInertia = 1 / body.inertia;
    body.mass = mass;
    body.inverseMass = 1 / body.mass;
    body.density = body.mass / body.area;
  };

  Body.setInertia = function (body, inertia) {
    body.inertia = inertia;
    body.inverseInertia = 1 / body.inertia;
  };

  Body.setVertices = function (body, vertices) {
    if (vertices[0].body === body) body.vertices = vertices;
    else body.vertices = Vertices.create(vertices, body);
    body.axes = Axes.fromVertices(body.vertices);
    body.area = Vertices.area(body.vertices);
    Body.setMass(body, body.density * body.area);
    var centre = Vertices.centre(body.vertices);
    Vertices.translate(body.vertices, centre, -1);
    Body.setInertia(body, Body._inertiaScale * Vertices.inertia(body.vertices, body.mass));
    Vertices.translate(body.vertices, body.position);
    Bounds.update(body.bounds, body.vertices, body.velocity);
  };

  // single-part bodies only (compound bodies are never created by these components)
  Body.setParts = function (body, parts) {
    parts = parts.slice(0);
    body.parts.length = 0;
    body.parts.push(body);
    body.parent = body;
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      if (part !== body) {
        part.parent = body;
        body.parts.push(part);
      }
    }
  };

  Body.setVelocity = function (body, velocity) {
    var timeScale = body.deltaTime / Body._baseDelta;
    body.positionPrev.x = body.position.x - velocity.x * timeScale;
    body.positionPrev.y = body.position.y - velocity.y * timeScale;
    body.velocity.x = (body.position.x - body.positionPrev.x) / timeScale;
    body.velocity.y = (body.position.y - body.positionPrev.y) / timeScale;
    body.speed = Vector.magnitude(body.velocity);
  };

  Body.setAngularVelocity = function (body, velocity) {
    var timeScale = body.deltaTime / Body._baseDelta;
    body.anglePrev = body.angle - velocity * timeScale;
    body.angularVelocity = (body.angle - body.anglePrev) / timeScale;
    body.angularSpeed = Math.abs(body.angularVelocity);
  };

  Body.update = function (body, deltaTime) {
    deltaTime = (typeof deltaTime !== 'undefined' ? deltaTime : (1000 / 60)) * body.timeScale;
    var deltaTimeSquared = deltaTime * deltaTime,
      correction = Body._timeCorrection ? deltaTime / (body.deltaTime || deltaTime) : 1;
    var frictionAir = 1 - body.frictionAir * (deltaTime / Common._baseDelta),
      velocityPrevX = (body.position.x - body.positionPrev.x) * correction,
      velocityPrevY = (body.position.y - body.positionPrev.y) * correction;
    body.velocity.x = (velocityPrevX * frictionAir) + (body.force.x / body.mass) * deltaTimeSquared;
    body.velocity.y = (velocityPrevY * frictionAir) + (body.force.y / body.mass) * deltaTimeSquared;
    body.positionPrev.x = body.position.x;
    body.positionPrev.y = body.position.y;
    body.position.x += body.velocity.x;
    body.position.y += body.velocity.y;
    body.deltaTime = deltaTime;
    body.angularVelocity = ((body.angle - body.anglePrev) * frictionAir * correction) + (body.torque / body.inertia) * deltaTimeSquared;
    body.anglePrev = body.angle;
    body.angle += body.angularVelocity;
    for (var i = 0; i < body.parts.length; i++) {
      var part = body.parts[i];
      Vertices.translate(part.vertices, body.velocity);
      if (i > 0) {
        part.position.x += body.velocity.x;
        part.position.y += body.velocity.y;
      }
      if (body.angularVelocity !== 0) {
        Vertices.rotate(part.vertices, body.angularVelocity, body.position);
        Axes.rotate(part.axes, body.angularVelocity);
        if (i > 0) Vector.rotateAbout(part.position, body.angularVelocity, body.position, part.position);
      }
      Bounds.update(part.bounds, part.vertices, body.velocity);
    }
  };

  Body.updateVelocities = function (body) {
    var timeScale = Body._baseDelta / body.deltaTime, bodyVelocity = body.velocity;
    bodyVelocity.x = (body.position.x - body.positionPrev.x) * timeScale;
    bodyVelocity.y = (body.position.y - body.positionPrev.y) * timeScale;
    body.speed = Math.sqrt((bodyVelocity.x * bodyVelocity.x) + (bodyVelocity.y * bodyVelocity.y));
    body.angularVelocity = (body.angle - body.anglePrev) * timeScale;
    body.angularSpeed = Math.abs(body.angularVelocity);
  };

  // ---- Bodies -----------------------------------------------------------------------------
  var Bodies = {};

  Bodies.rectangle = function (x, y, width, height, options) {
    options = options || {};
    var rectangle = {
      label: 'Rectangle Body',
      position: { x: x, y: y },
      vertices: Vertices.fromPath('L 0 0 L ' + width + ' 0 L ' + width + ' ' + height + ' L 0 ' + height)
    };
    if (options.chamfer) {
      var chamfer = options.chamfer;
      rectangle.vertices = Vertices.chamfer(rectangle.vertices, chamfer.radius, chamfer.quality, chamfer.qualityMin, chamfer.qualityMax);
      delete options.chamfer;
    }
    return Body.create(Common.extend({}, rectangle, options));
  };

  Bodies.circle = function (x, y, radius, options, maxSides) {
    options = options || {};
    var circle = { label: 'Circle Body', circleRadius: radius };
    maxSides = maxSides || 25;
    var sides = Math.ceil(Math.max(10, Math.min(maxSides, radius)));
    if (sides % 2 === 1) sides += 1;
    return Bodies.polygon(x, y, sides, radius, Common.extend({}, circle, options));
  };

  Bodies.polygon = function (x, y, sides, radius, options) {
    options = options || {};
    if (sides < 3) return Bodies.circle(x, y, radius, options);
    var theta = 2 * Math.PI / sides, path = '', offset = theta * 0.5;
    for (var i = 0; i < sides; i += 1) {
      var angle = offset + (i * theta), xx = Math.cos(angle) * radius, yy = Math.sin(angle) * radius;
      path += 'L ' + xx.toFixed(3) + ' ' + yy.toFixed(3) + ' ';
    }
    var polygon = { label: 'Polygon Body', position: { x: x, y: y }, vertices: Vertices.fromPath(path) };
    if (options.chamfer) {
      var chamfer = options.chamfer;
      polygon.vertices = Vertices.chamfer(polygon.vertices, chamfer.radius, chamfer.quality, chamfer.qualityMin, chamfer.qualityMax);
      delete options.chamfer;
    }
    return Body.create(Common.extend({}, polygon, options));
  };

  // ---- Composite --------------------------------------------------------------------------
  var Composite = {};

  Composite.create = function (options) {
    return Common.extend({
      id: Common.nextId(),
      type: 'composite',
      parent: null,
      isModified: false,
      bodies: [],
      constraints: [],
      composites: [],
      label: 'Composite',
      plugin: {},
      cache: { allBodies: null, allConstraints: null, allComposites: null }
    }, options);
  };

  Composite.setModified = function (composite, isModified, updateParents, updateChildren) {
    composite.isModified = isModified;
    if (isModified && composite.cache) {
      composite.cache.allBodies = null;
      composite.cache.allConstraints = null;
      composite.cache.allComposites = null;
    }
    if (updateParents && composite.parent) Composite.setModified(composite.parent, isModified, updateParents, updateChildren);
    if (updateChildren) {
      for (var i = 0; i < composite.composites.length; i++) {
        Composite.setModified(composite.composites[i], isModified, updateParents, updateChildren);
      }
    }
  };

  Composite.add = function (composite, object) {
    var objects = [].concat(object);
    for (var i = 0; i < objects.length; i++) {
      var obj = objects[i];
      switch (obj.type) {
        case 'body':
          if (obj.parent !== obj) break;
          Composite.addBody(composite, obj);
          break;
        case 'constraint':
          Composite.addConstraint(composite, obj);
          break;
        case 'mouseConstraint':
          Composite.addConstraint(composite, obj.constraint);
          break;
      }
    }
    return composite;
  };

  Composite.remove = function (composite, object, deep) {
    var objects = [].concat(object);
    for (var i = 0; i < objects.length; i++) {
      var obj = objects[i];
      switch (obj.type) {
        case 'body': Composite.removeBody(composite, obj, deep); break;
        case 'constraint': Composite.removeConstraint(composite, obj, deep); break;
        case 'mouseConstraint': Composite.removeConstraint(composite, obj.constraint); break;
      }
    }
    return composite;
  };

  Composite.addBody = function (composite, body) {
    composite.bodies.push(body);
    Composite.setModified(composite, true, true, false);
    return composite;
  };

  Composite.removeBody = function (composite, body) {
    var position = Common.indexOf(composite.bodies, body);
    if (position !== -1) {
      composite.bodies.splice(position, 1);
      Composite.setModified(composite, true, true, false);
    }
    return composite;
  };

  Composite.addConstraint = function (composite, constraint) {
    composite.constraints.push(constraint);
    Composite.setModified(composite, true, true, false);
    return composite;
  };

  Composite.removeConstraint = function (composite, constraint) {
    var position = Common.indexOf(composite.constraints, constraint);
    if (position !== -1) {
      composite.constraints.splice(position, 1);
      Composite.setModified(composite, true, true, false);
    }
    return composite;
  };

  Composite.clear = function (composite, keepStatic) {
    if (keepStatic) composite.bodies = composite.bodies.filter(function (body) { return body.isStatic; });
    else composite.bodies.length = 0;
    composite.constraints.length = 0;
    composite.composites.length = 0;
    Composite.setModified(composite, true, true, false);
    return composite;
  };

  Composite.allBodies = function (composite) {
    if (composite.cache && composite.cache.allBodies) return composite.cache.allBodies;
    var bodies = [].concat(composite.bodies);
    for (var i = 0; i < composite.composites.length; i++) bodies = bodies.concat(Composite.allBodies(composite.composites[i]));
    if (composite.cache) composite.cache.allBodies = bodies;
    return bodies;
  };

  Composite.allConstraints = function (composite) {
    if (composite.cache && composite.cache.allConstraints) return composite.cache.allConstraints;
    var constraints = [].concat(composite.constraints);
    for (var i = 0; i < composite.composites.length; i++) constraints = constraints.concat(Composite.allConstraints(composite.composites[i]));
    if (composite.cache) composite.cache.allConstraints = constraints;
    return constraints;
  };

  // ---- Contact / Pair / Pairs -------------------------------------------------------------
  var Contact = {};
  Contact.create = function (vertex) { return { vertex: vertex, normalImpulse: 0, tangentImpulse: 0 }; };

  var Pair = {};

  Pair.create = function (collision, timestamp) {
    var bodyA = collision.bodyA, bodyB = collision.bodyB;
    var pair = {
      id: Pair.id(bodyA, bodyB),
      bodyA: bodyA,
      bodyB: bodyB,
      collision: collision,
      contacts: [],
      activeContacts: [],
      separation: 0,
      isActive: true,
      confirmedActive: true,
      isSensor: bodyA.isSensor || bodyB.isSensor,
      timeCreated: timestamp,
      timeUpdated: timestamp,
      inverseMass: 0,
      friction: 0,
      frictionStatic: 0,
      restitution: 0,
      slop: 0
    };
    Pair.update(pair, collision, timestamp);
    return pair;
  };

  Pair.update = function (pair, collision, timestamp) {
    var contacts = pair.contacts, supports = collision.supports, activeContacts = pair.activeContacts,
      parentA = collision.parentA, parentB = collision.parentB, parentAVerticesLength = parentA.vertices.length;
    pair.isActive = true;
    pair.timeUpdated = timestamp;
    pair.collision = collision;
    pair.separation = collision.depth;
    pair.inverseMass = parentA.inverseMass + parentB.inverseMass;
    pair.friction = parentA.friction < parentB.friction ? parentA.friction : parentB.friction;
    pair.frictionStatic = parentA.frictionStatic > parentB.frictionStatic ? parentA.frictionStatic : parentB.frictionStatic;
    pair.restitution = parentA.restitution > parentB.restitution ? parentA.restitution : parentB.restitution;
    pair.slop = parentA.slop > parentB.slop ? parentA.slop : parentB.slop;
    collision.pair = pair;
    activeContacts.length = 0;
    for (var i = 0; i < supports.length; i++) {
      var support = supports[i],
        contactId = support.body === parentA ? support.index : parentAVerticesLength + support.index,
        contact = contacts[contactId];
      if (contact) activeContacts.push(contact);
      else activeContacts.push(contacts[contactId] = Contact.create(support));
    }
  };

  Pair.setActive = function (pair, isActive, timestamp) {
    if (isActive) {
      pair.isActive = true;
      pair.timeUpdated = timestamp;
    } else {
      pair.isActive = false;
      pair.activeContacts.length = 0;
    }
  };

  Pair.id = function (bodyA, bodyB) {
    if (bodyA.id < bodyB.id) return 'A' + bodyA.id + 'B' + bodyB.id;
    return 'A' + bodyB.id + 'B' + bodyA.id;
  };

  var Pairs = {};

  Pairs.create = function (options) {
    return Common.extend({ table: {}, list: [], collisionStart: [], collisionActive: [], collisionEnd: [] }, options);
  };

  Pairs.update = function (pairs, collisions, timestamp) {
    var pairsList = pairs.list, pairsListLength = pairsList.length, pairsTable = pairs.table,
      collisionsLength = collisions.length, collisionStart = pairs.collisionStart,
      collisionEnd = pairs.collisionEnd, collisionActive = pairs.collisionActive,
      collision, pairIndex, pair, i;
    collisionStart.length = 0;
    collisionEnd.length = 0;
    collisionActive.length = 0;
    for (i = 0; i < pairsListLength; i++) pairsList[i].confirmedActive = false;
    for (i = 0; i < collisionsLength; i++) {
      collision = collisions[i];
      pair = collision.pair;
      if (pair) {
        if (pair.isActive) collisionActive.push(pair);
        else collisionStart.push(pair);
        Pair.update(pair, collision, timestamp);
        pair.confirmedActive = true;
      } else {
        pair = Pair.create(collision, timestamp);
        pairsTable[pair.id] = pair;
        collisionStart.push(pair);
        pairsList.push(pair);
      }
    }
    var removePairIndex = [];
    pairsListLength = pairsList.length;
    for (i = 0; i < pairsListLength; i++) {
      pair = pairsList[i];
      if (!pair.confirmedActive) {
        Pair.setActive(pair, false, timestamp);
        collisionEnd.push(pair);
        if (!pair.collision.bodyA.isSleeping && !pair.collision.bodyB.isSleeping) removePairIndex.push(i);
      }
    }
    for (i = 0; i < removePairIndex.length; i++) {
      pairIndex = removePairIndex[i] - i;
      pair = pairsList[pairIndex];
      pairsList.splice(pairIndex, 1);
      delete pairsTable[pair.id];
    }
  };

  Pairs.clear = function (pairs) {
    pairs.table = {};
    pairs.list.length = 0;
    pairs.collisionStart.length = 0;
    pairs.collisionActive.length = 0;
    pairs.collisionEnd.length = 0;
    return pairs;
  };

  // ---- Collision --------------------------------------------------------------------------
  var Collision = {};
  var _supports = [];
  var _overlapAB = { overlap: 0, axis: null };
  var _overlapBA = { overlap: 0, axis: null };

  Collision.create = function (bodyA, bodyB) {
    return {
      pair: null,
      collided: false,
      bodyA: bodyA,
      bodyB: bodyB,
      parentA: bodyA.parent,
      parentB: bodyB.parent,
      depth: 0,
      normal: { x: 0, y: 0 },
      tangent: { x: 0, y: 0 },
      penetration: { x: 0, y: 0 },
      supports: []
    };
  };

  Collision.collides = function (bodyA, bodyB, pairs) {
    Collision._overlapAxes(_overlapAB, bodyA.vertices, bodyB.vertices, bodyA.axes);
    if (_overlapAB.overlap <= 0) return null;
    Collision._overlapAxes(_overlapBA, bodyB.vertices, bodyA.vertices, bodyB.axes);
    if (_overlapBA.overlap <= 0) return null;

    var pair = pairs && pairs.table[Pair.id(bodyA, bodyB)], collision;
    if (!pair) {
      collision = Collision.create(bodyA, bodyB);
      collision.collided = true;
      collision.bodyA = bodyA.id < bodyB.id ? bodyA : bodyB;
      collision.bodyB = bodyA.id < bodyB.id ? bodyB : bodyA;
      collision.parentA = collision.bodyA.parent;
      collision.parentB = collision.bodyB.parent;
    } else {
      collision = pair.collision;
    }
    bodyA = collision.bodyA;
    bodyB = collision.bodyB;

    var minOverlap = _overlapAB.overlap < _overlapBA.overlap ? _overlapAB : _overlapBA;
    var normal = collision.normal, supports = collision.supports,
      minAxis = minOverlap.axis, minAxisX = minAxis.x, minAxisY = minAxis.y;
    if (minAxisX * (bodyB.position.x - bodyA.position.x) + minAxisY * (bodyB.position.y - bodyA.position.y) < 0) {
      normal.x = minAxisX;
      normal.y = minAxisY;
    } else {
      normal.x = -minAxisX;
      normal.y = -minAxisY;
    }
    collision.tangent.x = -normal.y;
    collision.tangent.y = normal.x;
    collision.depth = minOverlap.overlap;
    collision.penetration.x = normal.x * collision.depth;
    collision.penetration.y = normal.y * collision.depth;

    // shares one scratch array between both calls, exactly as matter-js does
    var supportsB = Collision._findSupports(bodyA, bodyB, normal, 1), supportCount = 0;
    if (Vertices.contains(bodyA.vertices, supportsB[0])) supports[supportCount++] = supportsB[0];
    if (Vertices.contains(bodyA.vertices, supportsB[1])) supports[supportCount++] = supportsB[1];
    if (supportCount < 2) {
      var supportsA = Collision._findSupports(bodyB, bodyA, normal, -1);
      if (Vertices.contains(bodyB.vertices, supportsA[0])) supports[supportCount++] = supportsA[0];
      if (supportCount < 2 && Vertices.contains(bodyB.vertices, supportsA[1])) supports[supportCount++] = supportsA[1];
    }
    if (supportCount === 0) supports[supportCount++] = supportsB[0];
    supports.length = supportCount;
    return collision;
  };

  Collision._overlapAxes = function (result, verticesA, verticesB, axes) {
    var verticesALength = verticesA.length, verticesBLength = verticesB.length,
      verticesAX = verticesA[0].x, verticesAY = verticesA[0].y,
      verticesBX = verticesB[0].x, verticesBY = verticesB[0].y,
      axesLength = axes.length, overlapMin = Number.MAX_VALUE, overlapAxisNumber = 0,
      overlap, overlapAB, overlapBA, dot, i, j;
    for (i = 0; i < axesLength; i++) {
      var axis = axes[i], axisX = axis.x, axisY = axis.y,
        minA = verticesAX * axisX + verticesAY * axisY,
        minB = verticesBX * axisX + verticesBY * axisY,
        maxA = minA, maxB = minB;
      for (j = 1; j < verticesALength; j += 1) {
        dot = verticesA[j].x * axisX + verticesA[j].y * axisY;
        if (dot > maxA) maxA = dot;
        else if (dot < minA) minA = dot;
      }
      for (j = 1; j < verticesBLength; j += 1) {
        dot = verticesB[j].x * axisX + verticesB[j].y * axisY;
        if (dot > maxB) maxB = dot;
        else if (dot < minB) minB = dot;
      }
      overlapAB = maxA - minB;
      overlapBA = maxB - minA;
      overlap = overlapAB < overlapBA ? overlapAB : overlapBA;
      if (overlap < overlapMin) {
        overlapMin = overlap;
        overlapAxisNumber = i;
        if (overlap <= 0) break;
      }
    }
    result.axis = axes[overlapAxisNumber];
    result.overlap = overlapMin;
  };

  Collision._findSupports = function (bodyA, bodyB, normal, direction) {
    var vertices = bodyB.vertices, verticesLength = vertices.length,
      bodyAPositionX = bodyA.position.x, bodyAPositionY = bodyA.position.y,
      normalX = normal.x * direction, normalY = normal.y * direction,
      nearestDistance = Number.MAX_VALUE, vertexA, vertexB, vertexC, distance, j;
    for (j = 0; j < verticesLength; j += 1) {
      vertexB = vertices[j];
      distance = normalX * (bodyAPositionX - vertexB.x) + normalY * (bodyAPositionY - vertexB.y);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        vertexA = vertexB;
      }
    }
    vertexC = vertices[(verticesLength + vertexA.index - 1) % verticesLength];
    nearestDistance = normalX * (bodyAPositionX - vertexC.x) + normalY * (bodyAPositionY - vertexC.y);
    vertexB = vertices[(vertexA.index + 1) % verticesLength];
    if (normalX * (bodyAPositionX - vertexB.x) + normalY * (bodyAPositionY - vertexB.y) < nearestDistance) {
      _supports[0] = vertexA;
      _supports[1] = vertexB;
      return _supports;
    }
    _supports[0] = vertexA;
    _supports[1] = vertexC;
    return _supports;
  };

  // ---- Detector ---------------------------------------------------------------------------
  var Detector = {};

  Detector.create = function (options) {
    return Common.extend({ bodies: [], pairs: null }, options);
  };

  Detector.setBodies = function (detector, bodies) { detector.bodies = bodies.slice(0); };
  Detector.clear = function (detector) { detector.bodies = []; };

  Detector.collisions = function (detector) {
    var collisions = [], pairs = detector.pairs, bodies = detector.bodies, bodiesLength = bodies.length,
      canCollide = Detector.canCollide, collides = Collision.collides, i, j;
    bodies.sort(Detector._compareBoundsX);
    for (i = 0; i < bodiesLength; i++) {
      var bodyA = bodies[i], boundsA = bodyA.bounds, boundXMax = bodyA.bounds.max.x,
        boundYMax = bodyA.bounds.max.y, boundYMin = bodyA.bounds.min.y,
        bodyAStatic = bodyA.isStatic || bodyA.isSleeping, partsALength = bodyA.parts.length,
        partsASingle = partsALength === 1;
      for (j = i + 1; j < bodiesLength; j++) {
        var bodyB = bodies[j], boundsB = bodyB.bounds;
        if (boundsB.min.x > boundXMax) break;
        if (boundYMax < boundsB.min.y || boundYMin > boundsB.max.y) continue;
        if (bodyAStatic && (bodyB.isStatic || bodyB.isSleeping)) continue;
        if (!canCollide(bodyA.collisionFilter, bodyB.collisionFilter)) continue;
        var partsBLength = bodyB.parts.length;
        if (partsASingle && partsBLength === 1) {
          var collision = collides(bodyA, bodyB, pairs);
          if (collision) collisions.push(collision);
        } else {
          var partsAStart = partsALength > 1 ? 1 : 0, partsBStart = partsBLength > 1 ? 1 : 0;
          for (var k = partsAStart; k < partsALength; k++) {
            var partA = bodyA.parts[k];
            boundsA = partA.bounds;
            for (var z = partsBStart; z < partsBLength; z++) {
              var partB = bodyB.parts[z];
              boundsB = partB.bounds;
              if (boundsA.min.x > boundsB.max.x || boundsA.max.x < boundsB.min.x ||
                  boundsA.max.y < boundsB.min.y || boundsA.min.y > boundsB.max.y) continue;
              var partCollision = collides(partA, partB, pairs);
              if (partCollision) collisions.push(partCollision);
            }
          }
        }
      }
    }
    return collisions;
  };

  Detector.canCollide = function (filterA, filterB) {
    if (filterA.group === filterB.group && filterA.group !== 0) return filterA.group > 0;
    return (filterA.mask & filterB.category) !== 0 && (filterB.mask & filterA.category) !== 0;
  };

  Detector._compareBoundsX = function (bodyA, bodyB) { return bodyA.bounds.min.x - bodyB.bounds.min.x; };

  // ---- Resolver ---------------------------------------------------------------------------
  var Resolver = {
    _restingThresh: 2,
    _restingThreshTangent: Math.sqrt(6),
    _positionDampen: 0.9,
    _positionWarming: 0.8,
    _frictionNormalMultiplier: 5,
    _frictionMaxStatic: Number.MAX_VALUE
  };

  Resolver.preSolvePosition = function (pairs) {
    var i, pair, activeCount, pairsLength = pairs.length;
    for (i = 0; i < pairsLength; i++) {
      pair = pairs[i];
      if (!pair.isActive) continue;
      activeCount = pair.activeContacts.length;
      pair.collision.parentA.totalContacts += activeCount;
      pair.collision.parentB.totalContacts += activeCount;
    }
  };

  Resolver.solvePosition = function (pairs, delta, damping) {
    var i, pair, collision, bodyA, bodyB, normal, contactShare, positionImpulse,
      positionDampen = Resolver._positionDampen * (damping || 1),
      slopDampen = Common.clamp(delta / Common._baseDelta, 0, 1),
      pairsLength = pairs.length;
    for (i = 0; i < pairsLength; i++) {
      pair = pairs[i];
      if (!pair.isActive || pair.isSensor) continue;
      collision = pair.collision;
      bodyA = collision.parentA;
      bodyB = collision.parentB;
      normal = collision.normal;
      pair.separation = normal.x * (bodyB.positionImpulse.x + collision.penetration.x - bodyA.positionImpulse.x) +
        normal.y * (bodyB.positionImpulse.y + collision.penetration.y - bodyA.positionImpulse.y);
    }
    for (i = 0; i < pairsLength; i++) {
      pair = pairs[i];
      if (!pair.isActive || pair.isSensor) continue;
      collision = pair.collision;
      bodyA = collision.parentA;
      bodyB = collision.parentB;
      normal = collision.normal;
      positionImpulse = pair.separation - pair.slop * slopDampen;
      if (bodyA.isStatic || bodyB.isStatic) positionImpulse *= 2;
      if (!(bodyA.isStatic || bodyA.isSleeping)) {
        contactShare = positionDampen / bodyA.totalContacts;
        bodyA.positionImpulse.x += normal.x * positionImpulse * contactShare;
        bodyA.positionImpulse.y += normal.y * positionImpulse * contactShare;
      }
      if (!(bodyB.isStatic || bodyB.isSleeping)) {
        contactShare = positionDampen / bodyB.totalContacts;
        bodyB.positionImpulse.x -= normal.x * positionImpulse * contactShare;
        bodyB.positionImpulse.y -= normal.y * positionImpulse * contactShare;
      }
    }
  };

  Resolver.postSolvePosition = function (bodies) {
    var positionWarming = Resolver._positionWarming, bodiesLength = bodies.length,
      verticesTranslate = Vertices.translate, boundsUpdate = Bounds.update;
    for (var i = 0; i < bodiesLength; i++) {
      var body = bodies[i], positionImpulse = body.positionImpulse,
        positionImpulseX = positionImpulse.x, positionImpulseY = positionImpulse.y, velocity = body.velocity;
      body.totalContacts = 0;
      if (positionImpulseX !== 0 || positionImpulseY !== 0) {
        for (var j = 0; j < body.parts.length; j++) {
          var part = body.parts[j];
          verticesTranslate(part.vertices, positionImpulse);
          boundsUpdate(part.bounds, part.vertices, velocity);
          part.position.x += positionImpulseX;
          part.position.y += positionImpulseY;
        }
        body.positionPrev.x += positionImpulseX;
        body.positionPrev.y += positionImpulseY;
        if (positionImpulseX * velocity.x + positionImpulseY * velocity.y < 0) {
          positionImpulse.x = 0;
          positionImpulse.y = 0;
        } else {
          positionImpulse.x *= positionWarming;
          positionImpulse.y *= positionWarming;
        }
      }
    }
  };

  Resolver.preSolveVelocity = function (pairs) {
    var pairsLength = pairs.length, i, j;
    for (i = 0; i < pairsLength; i++) {
      var pair = pairs[i];
      if (!pair.isActive || pair.isSensor) continue;
      var contacts = pair.activeContacts, contactsLength = contacts.length, collision = pair.collision,
        bodyA = collision.parentA, bodyB = collision.parentB, normal = collision.normal, tangent = collision.tangent;
      for (j = 0; j < contactsLength; j++) {
        var contact = contacts[j], contactVertex = contact.vertex,
          normalImpulse = contact.normalImpulse, tangentImpulse = contact.tangentImpulse;
        if (normalImpulse !== 0 || tangentImpulse !== 0) {
          var impulseX = normal.x * normalImpulse + tangent.x * tangentImpulse,
            impulseY = normal.y * normalImpulse + tangent.y * tangentImpulse;
          if (!(bodyA.isStatic || bodyA.isSleeping)) {
            bodyA.positionPrev.x += impulseX * bodyA.inverseMass;
            bodyA.positionPrev.y += impulseY * bodyA.inverseMass;
            bodyA.anglePrev += bodyA.inverseInertia * ((contactVertex.x - bodyA.position.x) * impulseY - (contactVertex.y - bodyA.position.y) * impulseX);
          }
          if (!(bodyB.isStatic || bodyB.isSleeping)) {
            bodyB.positionPrev.x -= impulseX * bodyB.inverseMass;
            bodyB.positionPrev.y -= impulseY * bodyB.inverseMass;
            bodyB.anglePrev -= bodyB.inverseInertia * ((contactVertex.x - bodyB.position.x) * impulseY - (contactVertex.y - bodyB.position.y) * impulseX);
          }
        }
      }
    }
  };

  Resolver.solveVelocity = function (pairs, delta) {
    var timeScale = delta / Common._baseDelta, timeScaleSquared = timeScale * timeScale,
      timeScaleCubed = timeScaleSquared * timeScale,
      restingThresh = -Resolver._restingThresh * timeScale,
      restingThreshTangent = Resolver._restingThreshTangent,
      frictionNormalMultiplier = Resolver._frictionNormalMultiplier * timeScale,
      frictionMaxStatic = Resolver._frictionMaxStatic,
      pairsLength = pairs.length, tangentImpulse, maxFriction, i, j;
    for (i = 0; i < pairsLength; i++) {
      var pair = pairs[i];
      if (!pair.isActive || pair.isSensor) continue;
      var collision = pair.collision, bodyA = collision.parentA, bodyB = collision.parentB,
        bodyAVelocity = bodyA.velocity, bodyBVelocity = bodyB.velocity,
        normalX = collision.normal.x, normalY = collision.normal.y,
        tangentX = collision.tangent.x, tangentY = collision.tangent.y,
        contacts = pair.activeContacts, contactsLength = contacts.length,
        contactShare = 1 / contactsLength,
        inverseMassTotal = bodyA.inverseMass + bodyB.inverseMass,
        friction = pair.friction * pair.frictionStatic * frictionNormalMultiplier;
      bodyAVelocity.x = bodyA.position.x - bodyA.positionPrev.x;
      bodyAVelocity.y = bodyA.position.y - bodyA.positionPrev.y;
      bodyBVelocity.x = bodyB.position.x - bodyB.positionPrev.x;
      bodyBVelocity.y = bodyB.position.y - bodyB.positionPrev.y;
      bodyA.angularVelocity = bodyA.angle - bodyA.anglePrev;
      bodyB.angularVelocity = bodyB.angle - bodyB.anglePrev;
      for (j = 0; j < contactsLength; j++) {
        var contact = contacts[j], contactVertex = contact.vertex;
        var offsetAX = contactVertex.x - bodyA.position.x, offsetAY = contactVertex.y - bodyA.position.y,
          offsetBX = contactVertex.x - bodyB.position.x, offsetBY = contactVertex.y - bodyB.position.y;
        var velocityPointAX = bodyAVelocity.x - offsetAY * bodyA.angularVelocity,
          velocityPointAY = bodyAVelocity.y + offsetAX * bodyA.angularVelocity,
          velocityPointBX = bodyBVelocity.x - offsetBY * bodyB.angularVelocity,
          velocityPointBY = bodyBVelocity.y + offsetBX * bodyB.angularVelocity;
        var relativeVelocityX = velocityPointAX - velocityPointBX,
          relativeVelocityY = velocityPointAY - velocityPointBY;
        var normalVelocity = normalX * relativeVelocityX + normalY * relativeVelocityY,
          tangentVelocity = tangentX * relativeVelocityX + tangentY * relativeVelocityY;
        var normalOverlap = pair.separation + normalVelocity;
        var normalForce = Math.min(normalOverlap, 1);
        normalForce = normalOverlap < 0 ? 0 : normalForce;
        var frictionLimit = normalForce * friction;
        if (tangentVelocity < -frictionLimit || tangentVelocity > frictionLimit) {
          maxFriction = tangentVelocity > 0 ? tangentVelocity : -tangentVelocity;
          tangentImpulse = pair.friction * (tangentVelocity > 0 ? 1 : -1) * timeScaleCubed;
          if (tangentImpulse < -maxFriction) tangentImpulse = -maxFriction;
          else if (tangentImpulse > maxFriction) tangentImpulse = maxFriction;
        } else {
          tangentImpulse = tangentVelocity;
          maxFriction = frictionMaxStatic;
        }
        var oAcN = offsetAX * normalY - offsetAY * normalX, oBcN = offsetBX * normalY - offsetBY * normalX,
          share = contactShare / (inverseMassTotal + bodyA.inverseInertia * oAcN * oAcN + bodyB.inverseInertia * oBcN * oBcN);
        var normalImpulse = (1 + pair.restitution) * normalVelocity * share;
        tangentImpulse *= share;
        if (normalVelocity < restingThresh) {
          contact.normalImpulse = 0;
        } else {
          var contactNormalImpulse = contact.normalImpulse;
          contact.normalImpulse += normalImpulse;
          if (contact.normalImpulse > 0) contact.normalImpulse = 0;
          normalImpulse = contact.normalImpulse - contactNormalImpulse;
        }
        if (tangentVelocity < -restingThreshTangent || tangentVelocity > restingThreshTangent) {
          contact.tangentImpulse = 0;
        } else {
          var contactTangentImpulse = contact.tangentImpulse;
          contact.tangentImpulse += tangentImpulse;
          if (contact.tangentImpulse < -maxFriction) contact.tangentImpulse = -maxFriction;
          if (contact.tangentImpulse > maxFriction) contact.tangentImpulse = maxFriction;
          tangentImpulse = contact.tangentImpulse - contactTangentImpulse;
        }
        var impulseX = normalX * normalImpulse + tangentX * tangentImpulse,
          impulseY = normalY * normalImpulse + tangentY * tangentImpulse;
        if (!(bodyA.isStatic || bodyA.isSleeping)) {
          bodyA.positionPrev.x += impulseX * bodyA.inverseMass;
          bodyA.positionPrev.y += impulseY * bodyA.inverseMass;
          bodyA.anglePrev += (offsetAX * impulseY - offsetAY * impulseX) * bodyA.inverseInertia;
        }
        if (!(bodyB.isStatic || bodyB.isSleeping)) {
          bodyB.positionPrev.x -= impulseX * bodyB.inverseMass;
          bodyB.positionPrev.y -= impulseY * bodyB.inverseMass;
          bodyB.anglePrev -= (offsetBX * impulseY - offsetBY * impulseX) * bodyB.inverseInertia;
        }
      }
    }
  };

  // ---- Constraint -------------------------------------------------------------------------
  var Constraint = { _warming: 0.4, _torqueDampen: 1, _minLength: 0.000001 };

  Constraint.create = function (options) {
    var constraint = options;
    if (constraint.bodyA && !constraint.pointA) constraint.pointA = { x: 0, y: 0 };
    if (constraint.bodyB && !constraint.pointB) constraint.pointB = { x: 0, y: 0 };
    var initialPointA = constraint.bodyA ? Vector.add(constraint.bodyA.position, constraint.pointA) : constraint.pointA,
      initialPointB = constraint.bodyB ? Vector.add(constraint.bodyB.position, constraint.pointB) : constraint.pointB,
      length = Vector.magnitude(Vector.sub(initialPointA, initialPointB));
    constraint.length = typeof constraint.length !== 'undefined' ? constraint.length : length;
    constraint.id = constraint.id || Common.nextId();
    constraint.label = constraint.label || 'Constraint';
    constraint.type = 'constraint';
    constraint.stiffness = constraint.stiffness || (constraint.length > 0 ? 1 : 0.7);
    constraint.damping = constraint.damping || 0;
    constraint.angularStiffness = constraint.angularStiffness || 0;
    constraint.angleA = constraint.bodyA ? constraint.bodyA.angle : constraint.angleA;
    constraint.angleB = constraint.bodyB ? constraint.bodyB.angle : constraint.angleB;
    constraint.plugin = {};
    var render = { visible: true, lineWidth: 2, strokeStyle: '#ffffff', type: 'line', anchors: true };
    if (constraint.length === 0 && constraint.stiffness > 0.1) { render.type = 'pin'; render.anchors = false; }
    else if (constraint.stiffness < 0.9) render.type = 'spring';
    constraint.render = Common.extend(render, constraint.render);
    return constraint;
  };

  Constraint.preSolveAll = function (bodies) {
    for (var i = 0; i < bodies.length; i += 1) {
      var body = bodies[i], impulse = body.constraintImpulse;
      if (body.isStatic || (impulse.x === 0 && impulse.y === 0 && impulse.angle === 0)) continue;
      body.position.x += impulse.x;
      body.position.y += impulse.y;
      body.angle += impulse.angle;
    }
  };

  Constraint.solveAll = function (constraints, delta) {
    var timeScale = Common.clamp(delta / Common._baseDelta, 0, 1), i, constraint, fixedA, fixedB;
    for (i = 0; i < constraints.length; i += 1) {
      constraint = constraints[i];
      fixedA = !constraint.bodyA || (constraint.bodyA && constraint.bodyA.isStatic);
      fixedB = !constraint.bodyB || (constraint.bodyB && constraint.bodyB.isStatic);
      if (fixedA || fixedB) Constraint.solve(constraints[i], timeScale);
    }
    for (i = 0; i < constraints.length; i += 1) {
      constraint = constraints[i];
      fixedA = !constraint.bodyA || (constraint.bodyA && constraint.bodyA.isStatic);
      fixedB = !constraint.bodyB || (constraint.bodyB && constraint.bodyB.isStatic);
      if (!fixedA && !fixedB) Constraint.solve(constraints[i], timeScale);
    }
  };

  Constraint.solve = function (constraint, timeScale) {
    var bodyA = constraint.bodyA, bodyB = constraint.bodyB, pointA = constraint.pointA, pointB = constraint.pointB;
    if (!bodyA && !bodyB) return;
    if (bodyA && !bodyA.isStatic) {
      Vector.rotate(pointA, bodyA.angle - constraint.angleA, pointA);
      constraint.angleA = bodyA.angle;
    }
    if (bodyB && !bodyB.isStatic) {
      Vector.rotate(pointB, bodyB.angle - constraint.angleB, pointB);
      constraint.angleB = bodyB.angle;
    }
    var pointAWorld = pointA, pointBWorld = pointB;
    if (bodyA) pointAWorld = Vector.add(bodyA.position, pointA);
    if (bodyB) pointBWorld = Vector.add(bodyB.position, pointB);
    if (!pointAWorld || !pointBWorld) return;
    var delta = Vector.sub(pointAWorld, pointBWorld), currentLength = Vector.magnitude(delta);
    if (currentLength < Constraint._minLength) currentLength = Constraint._minLength;
    var difference = (currentLength - constraint.length) / currentLength,
      isRigid = constraint.stiffness >= 1 || constraint.length === 0,
      stiffness = isRigid ? constraint.stiffness * timeScale : constraint.stiffness * timeScale * timeScale,
      damping = constraint.damping * timeScale,
      force = Vector.mult(delta, difference * stiffness),
      massTotal = (bodyA ? bodyA.inverseMass : 0) + (bodyB ? bodyB.inverseMass : 0),
      inertiaTotal = (bodyA ? bodyA.inverseInertia : 0) + (bodyB ? bodyB.inverseInertia : 0),
      resistanceTotal = massTotal + inertiaTotal,
      torque, share, normal, normalVelocity, relativeVelocity;
    if (damping > 0) {
      var zero = Vector.create();
      normal = Vector.div(delta, currentLength);
      relativeVelocity = Vector.sub(
        bodyB && Vector.sub(bodyB.position, bodyB.positionPrev) || zero,
        bodyA && Vector.sub(bodyA.position, bodyA.positionPrev) || zero
      );
      normalVelocity = Vector.dot(normal, relativeVelocity);
    }
    if (bodyA && !bodyA.isStatic) {
      share = bodyA.inverseMass / massTotal;
      bodyA.constraintImpulse.x -= force.x * share;
      bodyA.constraintImpulse.y -= force.y * share;
      bodyA.position.x -= force.x * share;
      bodyA.position.y -= force.y * share;
      if (damping > 0) {
        bodyA.positionPrev.x -= damping * normal.x * normalVelocity * share;
        bodyA.positionPrev.y -= damping * normal.y * normalVelocity * share;
      }
      torque = (Vector.cross(pointA, force) / resistanceTotal) * Constraint._torqueDampen * bodyA.inverseInertia * (1 - constraint.angularStiffness);
      bodyA.constraintImpulse.angle -= torque;
      bodyA.angle -= torque;
    }
    if (bodyB && !bodyB.isStatic) {
      share = bodyB.inverseMass / massTotal;
      bodyB.constraintImpulse.x += force.x * share;
      bodyB.constraintImpulse.y += force.y * share;
      bodyB.position.x += force.x * share;
      bodyB.position.y += force.y * share;
      if (damping > 0) {
        bodyB.positionPrev.x += damping * normal.x * normalVelocity * share;
        bodyB.positionPrev.y += damping * normal.y * normalVelocity * share;
      }
      torque = (Vector.cross(pointB, force) / resistanceTotal) * Constraint._torqueDampen * bodyB.inverseInertia * (1 - constraint.angularStiffness);
      bodyB.constraintImpulse.angle += torque;
      bodyB.angle += torque;
    }
  };

  Constraint.postSolveAll = function (bodies) {
    for (var i = 0; i < bodies.length; i++) {
      var body = bodies[i], impulse = body.constraintImpulse;
      if (body.isStatic || (impulse.x === 0 && impulse.y === 0 && impulse.angle === 0)) continue;
      Sleeping.set(body, false);
      for (var j = 0; j < body.parts.length; j++) {
        var part = body.parts[j];
        Vertices.translate(part.vertices, impulse);
        if (j > 0) {
          part.position.x += impulse.x;
          part.position.y += impulse.y;
        }
        if (impulse.angle !== 0) {
          Vertices.rotate(part.vertices, impulse.angle, body.position);
          Axes.rotate(part.axes, impulse.angle);
          if (j > 0) Vector.rotateAbout(part.position, impulse.angle, body.position, part.position);
        }
        Bounds.update(part.bounds, part.vertices, body.velocity);
      }
      impulse.angle *= Constraint._warming;
      impulse.x *= Constraint._warming;
      impulse.y *= Constraint._warming;
    }
  };

  // ---- Engine -----------------------------------------------------------------------------
  var Engine = {};

  Engine.create = function (options) {
    options = options || {};
    var defaults = {
      positionIterations: 6,
      velocityIterations: 4,
      constraintIterations: 2,
      enableSleeping: false,
      events: [],
      plugin: {},
      gravity: { x: 0, y: 1, scale: 0.001 },
      timing: { timestamp: 0, timeScale: 1, lastDelta: 0, lastElapsed: 0 }
    };
    var engine = Common.extend(defaults, options);
    engine.world = options.world || Composite.create({ label: 'World' });
    engine.pairs = options.pairs || Pairs.create();
    engine.detector = options.detector || Detector.create();
    engine.world.gravity = engine.gravity;
    return engine;
  };

  // enableSleeping is never switched on by these components, so the Sleeping.update /
  // Sleeping.afterCollisions branches of matter's Engine.update are omitted.
  Engine.update = function (engine, delta) {
    var startTime = Common.now(), world = engine.world, detector = engine.detector, pairs = engine.pairs,
      timing = engine.timing, timestamp = timing.timestamp, i;
    delta = typeof delta !== 'undefined' ? delta : Common._baseDelta;
    delta *= timing.timeScale;
    timing.timestamp += delta;
    timing.lastDelta = delta;
    var event = { timestamp: timing.timestamp, delta: delta };
    Events.trigger(engine, 'beforeUpdate', event);
    var allBodies = Composite.allBodies(world), allConstraints = Composite.allConstraints(world);
    if (world.isModified) {
      Detector.setBodies(detector, allBodies);
      Composite.setModified(world, false, false, true);
    }
    Engine._bodiesApplyGravity(allBodies, engine.gravity);
    if (delta > 0) Engine._bodiesUpdate(allBodies, delta);
    Constraint.preSolveAll(allBodies);
    for (i = 0; i < engine.constraintIterations; i++) Constraint.solveAll(allConstraints, delta);
    Constraint.postSolveAll(allBodies);
    detector.pairs = engine.pairs;
    var collisions = Detector.collisions(detector);
    Pairs.update(pairs, collisions, timestamp);
    var positionDamping = Common.clamp(20 / engine.positionIterations, 0, 1);
    Resolver.preSolvePosition(pairs.list);
    for (i = 0; i < engine.positionIterations; i++) Resolver.solvePosition(pairs.list, delta, positionDamping);
    Resolver.postSolvePosition(allBodies);
    Constraint.preSolveAll(allBodies);
    for (i = 0; i < engine.constraintIterations; i++) Constraint.solveAll(allConstraints, delta);
    Constraint.postSolveAll(allBodies);
    Resolver.preSolveVelocity(pairs.list);
    for (i = 0; i < engine.velocityIterations; i++) Resolver.solveVelocity(pairs.list, delta);
    Engine._bodiesUpdateVelocities(allBodies);
    Engine._bodiesClearForces(allBodies);
    Events.trigger(engine, 'afterUpdate', event);
    engine.timing.lastElapsed = Common.now() - startTime;
    return engine;
  };

  Engine.clear = function (engine) {
    Pairs.clear(engine.pairs);
    Detector.clear(engine.detector);
  };

  Engine._bodiesClearForces = function (bodies) {
    for (var i = 0; i < bodies.length; i++) {
      var body = bodies[i];
      body.force.x = 0;
      body.force.y = 0;
      body.torque = 0;
    }
  };

  Engine._bodiesApplyGravity = function (bodies, gravity) {
    var gravityScale = typeof gravity.scale !== 'undefined' ? gravity.scale : 0.001;
    if ((gravity.x === 0 && gravity.y === 0) || gravityScale === 0) return;
    for (var i = 0; i < bodies.length; i++) {
      var body = bodies[i];
      if (body.isStatic || body.isSleeping) continue;
      body.force.y += body.mass * gravity.y * gravityScale;
      body.force.x += body.mass * gravity.x * gravityScale;
    }
  };

  Engine._bodiesUpdate = function (bodies, delta) {
    for (var i = 0; i < bodies.length; i++) {
      var body = bodies[i];
      if (body.isStatic || body.isSleeping) continue;
      Body.update(body, delta);
    }
  };

  Engine._bodiesUpdateVelocities = function (bodies) {
    for (var i = 0; i < bodies.length; i++) Body.updateVelocities(bodies[i]);
  };

  // ---- Runner (one engine step per animation frame, as in matter 0.19) ----------------------
  var Runner = {};

  Runner.create = function (options) {
    var runner = Common.extend({
      fps: 60,
      deltaSampleSize: 60,
      counterTimestamp: 0,
      frameCounter: 0,
      deltaHistory: [],
      timePrev: null,
      frameRequestId: null,
      isFixed: false,
      enabled: true
    }, options);
    runner.delta = runner.delta || 1000 / runner.fps;
    runner.deltaMin = runner.deltaMin || 1000 / runner.fps;
    runner.deltaMax = runner.deltaMax || 1000 / (runner.fps * 0.5);
    runner.fps = 1000 / runner.delta;
    return runner;
  };

  Runner.run = function (runner, engine) {
    (function run(time) {
      if (runner._destroyed) return; // teardown only: ends every loop started on this runner
      runner.frameRequestId = raf(run);
      if (time && runner.enabled) Runner.tick(runner, engine, time);
    })();
    return runner;
  };

  Runner.tick = function (runner, engine, time) {
    var delta;
    if (runner.isFixed) {
      delta = runner.delta;
    } else {
      delta = (time - runner.timePrev) || runner.delta;
      runner.timePrev = time;
      runner.deltaHistory.push(delta);
      runner.deltaHistory = runner.deltaHistory.slice(-runner.deltaSampleSize);
      delta = Math.min.apply(null, runner.deltaHistory);
      delta = delta < runner.deltaMin ? runner.deltaMin : delta;
      delta = delta > runner.deltaMax ? runner.deltaMax : delta;
      runner.delta = delta;
    }
    runner.frameCounter += 1;
    if (time - runner.counterTimestamp >= 1000) {
      runner.fps = runner.frameCounter * ((time - runner.counterTimestamp) / 1000);
      runner.counterTimestamp = time;
      runner.frameCounter = 0;
    }
    Engine.update(engine, delta);
  };

  Runner.stop = function (runner) { caf(runner.frameRequestId); };

  // ---- Mouse ------------------------------------------------------------------------------
  var Mouse = {};

  Mouse.create = function (element) {
    var mouse = {};
    mouse.element = element || document.body;
    mouse.absolute = { x: 0, y: 0 };
    mouse.position = { x: 0, y: 0 };
    mouse.mousedownPosition = { x: 0, y: 0 };
    mouse.mouseupPosition = { x: 0, y: 0 };
    mouse.offset = { x: 0, y: 0 };
    mouse.scale = { x: 1, y: 1 };
    mouse.wheelDelta = 0;
    mouse.button = -1;
    mouse.pixelRatio = parseInt(mouse.element.getAttribute('data-pixel-ratio'), 10) || 1;
    mouse.sourceEvents = { mousemove: null, mousedown: null, mouseup: null, mousewheel: null };

    mouse.mousemove = function (event) {
      var position = Mouse._getRelativeMousePosition(event, mouse.element, mouse.pixelRatio);
      if (event.changedTouches) {
        mouse.button = 0;
        event.preventDefault();
      }
      mouse.absolute.x = position.x;
      mouse.absolute.y = position.y;
      mouse.position.x = mouse.absolute.x * mouse.scale.x + mouse.offset.x;
      mouse.position.y = mouse.absolute.y * mouse.scale.y + mouse.offset.y;
      mouse.sourceEvents.mousemove = event;
    };

    mouse.mousedown = function (event) {
      var position = Mouse._getRelativeMousePosition(event, mouse.element, mouse.pixelRatio);
      if (event.changedTouches) {
        mouse.button = 0;
        event.preventDefault();
      } else {
        mouse.button = event.button;
      }
      mouse.absolute.x = position.x;
      mouse.absolute.y = position.y;
      mouse.position.x = mouse.absolute.x * mouse.scale.x + mouse.offset.x;
      mouse.position.y = mouse.absolute.y * mouse.scale.y + mouse.offset.y;
      mouse.mousedownPosition.x = mouse.position.x;
      mouse.mousedownPosition.y = mouse.position.y;
      mouse.sourceEvents.mousedown = event;
    };

    mouse.mouseup = function (event) {
      var position = Mouse._getRelativeMousePosition(event, mouse.element, mouse.pixelRatio);
      if (event.changedTouches) event.preventDefault();
      mouse.button = -1;
      mouse.absolute.x = position.x;
      mouse.absolute.y = position.y;
      mouse.position.x = mouse.absolute.x * mouse.scale.x + mouse.offset.x;
      mouse.position.y = mouse.absolute.y * mouse.scale.y + mouse.offset.y;
      mouse.mouseupPosition.x = mouse.position.x;
      mouse.mouseupPosition.y = mouse.position.y;
      mouse.sourceEvents.mouseup = event;
    };

    mouse.mousewheel = function (event) {
      mouse.wheelDelta = Math.max(-1, Math.min(1, event.wheelDelta || -event.detail));
      event.preventDefault();
    };

    Mouse.setElement(mouse, mouse.element);
    return mouse;
  };

  Mouse.setElement = function (mouse, element) {
    mouse.element = element;
    element.addEventListener('mousemove', mouse.mousemove);
    element.addEventListener('mousedown', mouse.mousedown);
    element.addEventListener('mouseup', mouse.mouseup);
    element.addEventListener('mousewheel', mouse.mousewheel);
    element.addEventListener('DOMMouseScroll', mouse.mousewheel);
    element.addEventListener('touchmove', mouse.mousemove);
    element.addEventListener('touchstart', mouse.mousedown);
    element.addEventListener('touchend', mouse.mouseup);
  };

  // matter has no teardown for Mouse; used by destroy() only
  Mouse._detach = function (mouse) {
    var element = mouse.element;
    element.removeEventListener('mousemove', mouse.mousemove);
    element.removeEventListener('mousedown', mouse.mousedown);
    element.removeEventListener('mouseup', mouse.mouseup);
    element.removeEventListener('mousewheel', mouse.mousewheel);
    element.removeEventListener('DOMMouseScroll', mouse.mousewheel);
    element.removeEventListener('touchmove', mouse.mousemove);
    element.removeEventListener('touchstart', mouse.mousedown);
    element.removeEventListener('touchend', mouse.mouseup);
  };

  Mouse.clearSourceEvents = function (mouse) {
    mouse.sourceEvents.mousemove = null;
    mouse.sourceEvents.mousedown = null;
    mouse.sourceEvents.mouseup = null;
    mouse.sourceEvents.mousewheel = null;
    mouse.wheelDelta = 0;
  };

  Mouse._getRelativeMousePosition = function (event, element, pixelRatio) {
    var elementBounds = element.getBoundingClientRect(),
      rootNode = (document.documentElement || document.body.parentNode || document.body),
      scrollX = (win.pageXOffset !== undefined) ? win.pageXOffset : rootNode.scrollLeft,
      scrollY = (win.pageYOffset !== undefined) ? win.pageYOffset : rootNode.scrollTop,
      touches = event.changedTouches, x, y;
    if (touches) {
      x = touches[0].pageX - elementBounds.left - scrollX;
      y = touches[0].pageY - elementBounds.top - scrollY;
    } else {
      x = event.pageX - elementBounds.left - scrollX;
      y = event.pageY - elementBounds.top - scrollY;
    }
    return {
      x: x / (element.clientWidth / (element.width || element.clientWidth) * pixelRatio),
      y: y / (element.clientHeight / (element.height || element.clientHeight) * pixelRatio)
    };
  };

  // ---- MouseConstraint --------------------------------------------------------------------
  var MouseConstraint = {};

  MouseConstraint.create = function (engine, options) {
    var mouse = (engine ? engine.mouse : null) || (options ? options.mouse : null);
    if (!mouse) mouse = Mouse.create(options && options.element);
    var constraint = Constraint.create({
      label: 'Mouse Constraint',
      pointA: mouse.position,
      pointB: { x: 0, y: 0 },
      length: 0.01,
      stiffness: 0.1,
      angularStiffness: 1,
      render: { strokeStyle: '#90EE90', lineWidth: 3 }
    });
    var defaults = {
      type: 'mouseConstraint',
      mouse: mouse,
      element: null,
      body: null,
      constraint: constraint,
      collisionFilter: { category: 0x0001, mask: 0xFFFFFFFF, group: 0 }
    };
    var mouseConstraint = Common.extend(defaults, options);
    Events.on(engine, 'beforeUpdate', function () {
      var allBodies = Composite.allBodies(engine.world);
      MouseConstraint.update(mouseConstraint, allBodies);
      MouseConstraint._triggerEvents(mouseConstraint);
    });
    return mouseConstraint;
  };

  MouseConstraint.update = function (mouseConstraint, bodies) {
    var mouse = mouseConstraint.mouse, constraint = mouseConstraint.constraint, body = mouseConstraint.body;
    if (mouse.button === 0) {
      if (!constraint.bodyB) {
        for (var i = 0; i < bodies.length; i++) {
          body = bodies[i];
          if (Bounds.contains(body.bounds, mouse.position) &&
              Detector.canCollide(body.collisionFilter, mouseConstraint.collisionFilter)) {
            for (var j = body.parts.length > 1 ? 1 : 0; j < body.parts.length; j++) {
              var part = body.parts[j];
              if (Vertices.contains(part.vertices, mouse.position)) {
                constraint.pointA = mouse.position;
                constraint.bodyB = mouseConstraint.body = body;
                constraint.pointB = { x: mouse.position.x - body.position.x, y: mouse.position.y - body.position.y };
                constraint.angleB = body.angle;
                Sleeping.set(body, false);
                break;
              }
            }
          }
        }
      } else {
        Sleeping.set(constraint.bodyB, false);
        constraint.pointA = mouse.position;
      }
    } else {
      constraint.bodyB = mouseConstraint.body = null;
      constraint.pointB = null;
    }
  };

  MouseConstraint._triggerEvents = function (mouseConstraint) {
    Mouse.clearSourceEvents(mouseConstraint.mouse);
  };

  // ---- Render (canvas, sprite path; used by the emitter) ------------------------------------
  var Render = {};

  Render.create = function (options) {
    var defaults = {
      engine: null,
      element: null,
      canvas: null,
      mouse: null,
      frameRequestId: null,
      options: {
        width: 800,
        height: 600,
        pixelRatio: 1,
        background: '#14151f',
        wireframeBackground: '#14151f',
        hasBounds: !!options.bounds,
        enabled: true,
        wireframes: true,
        showSleeping: true
      }
    };
    var render = Common.extend(defaults, options);
    if (render.canvas) {
      render.canvas.width = render.options.width || render.canvas.width;
      render.canvas.height = render.options.height || render.canvas.height;
    }
    render.mouse = options.mouse;
    render.engine = options.engine;
    render.canvas = render.canvas || _createCanvas(render.options.width, render.options.height);
    render.context = render.canvas.getContext('2d');
    render.textures = {};
    render.bounds = render.bounds || { min: { x: 0, y: 0 }, max: { x: render.canvas.width, y: render.canvas.height } };
    if (render.options.pixelRatio !== 1) Render.setPixelRatio(render, render.options.pixelRatio);
    if (Common.isElement(render.element)) render.element.appendChild(render.canvas);
    return render;
  };

  Render.run = function (render) {
    (function loop(time) {
      render.frameRequestId = raf(loop);
      Render.world(render, time);
    })();
  };

  Render.stop = function (render) { caf(render.frameRequestId); };

  Render.setPixelRatio = function (render, pixelRatio) {
    var options = render.options, canvas = render.canvas;
    options.pixelRatio = pixelRatio;
    canvas.setAttribute('data-pixel-ratio', pixelRatio);
    canvas.width = options.width * pixelRatio;
    canvas.height = options.height * pixelRatio;
    canvas.style.width = options.width + 'px';
    canvas.style.height = options.height + 'px';
  };

  // non-bounded view, wireframes off (the only configuration the emitter uses)
  Render.world = function (render) {
    var engine = render.engine, world = engine.world, canvas = render.canvas, context = render.context,
      options = render.options, bodies = Composite.allBodies(world),
      background = options.wireframes ? options.wireframeBackground : options.background;
    if (render.currentBackground !== background) _applyBackground(render, background);
    context.globalCompositeOperation = 'source-in';
    context.fillStyle = 'transparent';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.globalCompositeOperation = 'source-over';
    if (render.options.pixelRatio !== 1) {
      render.context.setTransform(render.options.pixelRatio, 0, 0, render.options.pixelRatio, 0, 0);
    }
    Render.bodies(render, bodies, context);
  };

  Render.bodies = function (render, bodies, context) {
    var c = context, options = render.options, body, part, i, k;
    for (i = 0; i < bodies.length; i++) {
      body = bodies[i];
      if (!body.render.visible) continue;
      for (k = body.parts.length > 1 ? 1 : 0; k < body.parts.length; k++) {
        part = body.parts[k];
        if (!part.render.visible) continue;
        if (options.showSleeping && body.isSleeping) c.globalAlpha = 0.5 * part.render.opacity;
        else if (part.render.opacity !== 1) c.globalAlpha = part.render.opacity;
        if (part.render.sprite && part.render.sprite.texture && !options.wireframes) {
          var sprite = part.render.sprite, texture = _getTexture(render, sprite.texture);
          c.translate(part.position.x, part.position.y);
          c.rotate(part.angle);
          c.drawImage(
            texture,
            texture.width * -sprite.xOffset * sprite.xScale,
            texture.height * -sprite.yOffset * sprite.yScale,
            texture.width * sprite.xScale,
            texture.height * sprite.yScale
          );
          c.rotate(-part.angle);
          c.translate(-part.position.x, -part.position.y);
        }
        c.globalAlpha = 1;
      }
    }
  };

  var _createCanvas = function (width, height) {
    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.oncontextmenu = function () { return false; };
    canvas.onselectstart = function () { return false; };
    return canvas;
  };

  var _getTexture = function (render, imagePath) {
    var image = render.textures[imagePath];
    if (image) return image;
    image = render.textures[imagePath] = new Image();
    image.src = imagePath;
    return image;
  };

  var _applyBackground = function (render, background) {
    var cssBackground = background;
    if (/(jpg|gif|png)$/.test(background)) cssBackground = 'url(' + background + ')';
    render.canvas.style.background = cssBackground;
    render.canvas.style.backgroundSize = 'contain';
    render.currentBackground = background;
  };

  /* ======================================================================================
   * Helpers
   * ==================================================================================== */

  function withDefaults(defaults, opts) {
    var out = {}, key;
    for (key in defaults) out[key] = defaults[key];
    if (opts) for (key in opts) if (opts[key] !== undefined) out[key] = opts[key];
    return out;
  }

  function setStyles(el, styles) {
    for (var key in styles) el.style[key] = styles[key];
  }

  /* ======================================================================================
   * Gravity pills  (Framer component Vr)
   * ==================================================================================== */

  var PILL_DEFAULTS = {
    items: ['UI/UX', 'Framer', 'Scroll To View', 'Fixed Overlap', 'Correct Boundaries', 'Padding Controls', 'Fonts & Weight', 'Stroke'],
    triggerThreshold: 10,
    triggerDelay: 0,
    gravityScale: 1,
    bounce: 0.5,
    mouseInteraction: true,
    backgroundColor: '#FFFFFF',
    pillColor: '#222222',
    textColor: '#FFFFFF',
    pillRadius: -1,
    font: { fontFamily: 'Inter', fontWeight: '600' },
    fontSize: 16,
    paddingTop: 12,
    paddingRight: 24,
    paddingBottom: 12,
    paddingLeft: 24,
    borderWidth: 0,
    borderColor: '#222222'
  };

  function pills(containerEl, opts) {
    var p = withDefaults(PILL_DEFAULTS, opts);
    var items = p.items || [];
    var font = p.font || {};
    var fontFamily = font.fontFamily || 'sans-serif';
    var fontWeight = font.fontWeight || 'normal';
    var fontStyle = font.fontStyle || 'normal';
    var interactive = !!p.mouseInteraction;

    // root: the component's own wrapper div
    var root = document.createElement('div');
    setStyles(root, {
      width: '100%',
      height: '100%',
      position: 'relative',
      overflow: 'hidden',
      boxSizing: 'border-box',
      backgroundColor: p.backgroundColor
    });

    var pillStyle = {
      position: 'absolute',
      top: '0px',
      left: '0px',
      paddingTop: p.paddingTop + 'px',
      paddingRight: p.paddingRight + 'px',
      paddingBottom: p.paddingBottom + 'px',
      paddingLeft: p.paddingLeft + 'px',
      backgroundColor: p.pillColor,
      color: p.textColor,
      borderWidth: p.borderWidth + 'px',
      borderStyle: p.borderWidth > 0 ? 'solid' : 'none',
      borderColor: p.borderColor,
      borderRadius: p.pillRadius === -1 ? '999px' : p.pillRadius + 'px',
      fontFamily: fontFamily,
      fontSize: p.fontSize + 'px',
      fontWeight: fontWeight,
      fontStyle: fontStyle,
      // the Framer page these pills come from computes to line-height/letter-spacing "normal";
      // pinned here so the host page's body styles can't change the pill size
      lineHeight: 'normal',
      letterSpacing: 'normal',
      boxSizing: 'border-box',
      whiteSpace: 'nowrap',
      userSelect: 'none',
      webkitUserSelect: 'none',
      cursor: interactive ? 'grab' : 'default',
      boxShadow: 'none',
      willChange: 'transform'
    };

    var els = items.map(function (text) {
      var el = document.createElement('div');
      setStyles(el, pillStyle);
      el.textContent = text;
      root.appendChild(el);
      return el;
    });

    // not measured yet: parked off-canvas, hidden (same as the original's first render)
    function applyReadyState(ready) {
      els.forEach(function (el) {
        el.style.transform = ready ? 'translate(-50%, -50%)' : 'translate(-9999px, -9999px)';
        el.style.opacity = ready ? '1' : '0';
        el.style.pointerEvents = ready && interactive ? 'auto' : 'none';
        el.style.visibility = ready ? 'visible' : 'hidden';
      });
    }
    applyReadyState(false);
    containerEl.appendChild(root);

    var destroyed = false;
    var sizes = null;
    var triggered = false;
    var triggerTimer = null;
    var engine = null, runner = null, mouseConstraint = null, mouse = null, walls = null, bodies = null;
    var domFrame = null;
    var inView = true, pageVisible = !document.hidden, running = false;

    function measure() {
      var out = els.map(function (el) {
        var r = el.getBoundingClientRect();
        return { width: r.width || 10, height: r.height || 10 };
      });
      return out;
    }

    // the original shows the pills (parked at the box's top-left corner) as soon as it has
    // measured them on mount; here the measuring happens when the drop starts (buildWorld),
    // after the font has loaded, so the bodies always match the rendered pills
    applyReadyState(true);

    function makeWalls(w, h) {
      var wallOptions = { isStatic: true, render: { visible: false } };
      return [
        Bodies.rectangle(w / 2, h + 50, w * 2, 100, wallOptions),
        Bodies.rectangle(-50, h / 2, 100, h * 2, wallOptions),
        Bodies.rectangle(w + 50, h / 2, 100, h * 2, wallOptions)
      ];
    }

    function syncDom() {
      for (var i = 0; i < bodies.length; i++) {
        var el = els[i];
        if (el) {
          var body = bodies[i], x = body.position.x, y = body.position.y, a = body.angle;
          el.style.transform = 'translate(-50%, -50%) translate(' + x + 'px, ' + y + 'px) rotate(' + a + 'rad)';
        }
      }
    }

    function domLoop() {
      syncDom();
      domFrame = raf(domLoop);
    }

    function start() {
      if (running || !engine) return;
      running = true;
      Runner.run(runner, engine);
      domLoop();
    }

    function stop() {
      if (!running) return;
      running = false;
      Runner.stop(runner);
      caf(domFrame);
      domFrame = null;
    }

    function updateRunning() {
      if (inView && pageVisible) start();
      else stop();
    }

    function buildWorld() {
      if (destroyed || engine) return;
      // re-measure now that the section is in view and its font has loaded
      sizes = measure();

      engine = Engine.create();
      engine.gravity.y = p.gravityScale;
      var w = root.clientWidth, h = root.clientHeight;
      walls = makeWalls(w, h);
      Composite.add(engine.world, walls);

      bodies = items.map(function (text, i) {
        var width = sizes[i].width, height = sizes[i].height,
          x = Math.random() * (w - width) + width / 2,
          y = -h - height * 3.5 * i;
        return Bodies.rectangle(x, y, width, height, {
          restitution: p.bounce,
          friction: 0.1,
          chamfer: { radius: p.pillRadius === -1 ? height / 2 : p.pillRadius },
          render: { visible: false }
        });
      });
      Composite.add(engine.world, bodies);

      if (interactive) {
        mouse = Mouse.create(root);
        mouseConstraint = MouseConstraint.create(engine, {
          mouse: mouse,
          constraint: { stiffness: 0.2, render: { visible: false } }
        });
        Composite.add(engine.world, mouseConstraint);
        // keep page scrolling: the wheel listeners are removed, as in the original
        mouseConstraint.mouse.element.removeEventListener('mousewheel', mouseConstraint.mouse.mousewheel);
        mouseConstraint.mouse.element.removeEventListener('DOMMouseScroll', mouseConstraint.mouse.mousewheel);
      }

      runner = Runner.create();
      updateRunning();
      syncDom();
    }

    function fontShorthand() {
      return fontStyle + ' ' + fontWeight + ' ' + p.fontSize + 'px ' + fontFamily;
    }

    function whenFontReady(cb) {
      var done = false;
      function go() { if (!done) { done = true; cb(); } }
      try {
        var fonts = document.fonts;
        if (!fonts || fonts.check(fontShorthand())) { go(); return; }
        fonts.load(fontShorthand()).then(go, go);
        setTimeout(go, 3000);
      } catch (e) { go(); }
    }

    function trigger() {
      if (triggered || destroyed) return;
      triggered = true;
      whenFontReady(buildWorld);
    }

    // scroll trigger: rootMargin bottom = Head Start (%), threshold 0
    var triggerObserver = new IntersectionObserver(function (entries) {
      var entry = entries[0];
      if (entry.isIntersecting && !triggered && !triggerTimer) {
        if (p.triggerDelay > 0) triggerTimer = setTimeout(function () { triggerTimer = null; trigger(); }, p.triggerDelay * 1000);
        else trigger();
        triggerObserver.disconnect();
      }
    }, { root: null, rootMargin: '0px 0px ' + p.triggerThreshold + '% 0px', threshold: 0 });
    triggerObserver.observe(root);

    // pause while off-screen / tab hidden (same head-start margin as the trigger, so a drop
    // that starts early still plays out before the section scrolls in)
    var visibilityObserver = new IntersectionObserver(function (entries) {
      var entry = entries[entries.length - 1];
      inView = entry ? entry.isIntersecting : true;
      updateRunning();
    }, { root: null, rootMargin: '0px 0px ' + p.triggerThreshold + '% 0px', threshold: 0 });
    visibilityObserver.observe(root);

    function onVisibilityChange() {
      pageVisible = !document.hidden;
      updateRunning();
    }
    document.addEventListener('visibilitychange', onVisibilityChange);

    // walls follow the container
    var resizeObserver = new ResizeObserver(function () {
      if (!engine) return;
      var w = root.clientWidth, h = root.clientHeight;
      if (!w || !h) return;
      Composite.remove(engine.world, walls);
      walls = makeWalls(w, h);
      Composite.add(engine.world, walls);
    });
    resizeObserver.observe(root);

    return {
      destroy: function () {
        if (destroyed) return;
        destroyed = true;
        clearTimeout(triggerTimer);
        triggerObserver.disconnect();
        visibilityObserver.disconnect();
        resizeObserver.disconnect();
        document.removeEventListener('visibilitychange', onVisibilityChange);
        if (runner) runner._destroyed = true;
        stop();
        if (engine) {
          if (mouseConstraint) {
            Composite.remove(engine.world, mouseConstraint);
            Mouse._detach(mouse);
          }
          Engine.clear(engine);
          Composite.clear(engine.world);
        }
        engine = runner = mouseConstraint = mouse = walls = bodies = null;
        if (root.parentNode) root.parentNode.removeChild(root);
      }
    };
  }

  /* ======================================================================================
   * Image emitter  (Framer component Je)
   * ==================================================================================== */

  var EMITTER_DEFAULTS = {
    images: [],
    defaultColor: '#3311EE',
    initialCount: 6,
    size: 64,
    sizeRandom: 0.2,
    shape: 'Match Image',
    emitRate: 18,
    throwStrength: 0.25,
    spin: 0.3,
    maxCount: 60,
    emitOnMove: true,
    gravity: 1,
    bounce: 0.4,
    backgroundColor: '#F4F5F7'
  };

  function emitter(containerEl, opts) {
    var props = withDefaults(EMITTER_DEFAULTS, opts);
    var destroyed = false;
    var timers = [];

    var h = document.createElement('div');
    setStyles(h, {
      width: '100%',
      height: '100%',
      position: 'relative',
      overflow: 'hidden',
      backgroundColor: props.backgroundColor,
      cursor: 'default'
    });
    containerEl.appendChild(h);

    var spawned = [];   // c.current: live pieces, oldest first
    var textures = [];  // l.current: loaded image descriptors

    // plain dot used when no PNG is given (or none loads)
    function dotTexture(color, size) {
      size = size || 128;
      var canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = color || '#3311EE';
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2 * 0.92, 0, Math.PI * 2);
      ctx.fill();
      return { url: canvas.toDataURL(), w: size, h: size };
    }

    // ---- effect 1: load the images -------------------------------------------------------
    var images = (props.images || []).filter(Boolean);
    if (!images.length) {
      textures = [dotTexture(props.defaultColor)];
    } else {
      Promise.all(images.map(function (src) {
        return new Promise(function (resolve) {
          var img = new Image();
          img.onload = function () { resolve({ url: src, w: img.naturalWidth || 128, h: img.naturalHeight || 128 }); };
          img.onerror = function () { resolve(null); };
          img.src = src;
        });
      })).then(function (loaded) {
        if (destroyed) return;
        var ok = loaded.filter(Boolean);
        textures = ok.length ? ok : [dotTexture(props.defaultColor)];
      });
    }

    // ---- effect 2: engine, renderer, walls, input, observers -------------------------------
    var width = h.clientWidth || 100,
      height = h.clientHeight || 100,
      pixelRatio = Math.min(win.devicePixelRatio || 1, 2),
      engine = Engine.create();
    engine.gravity.y = props.gravity;

    var render = Render.create({
      element: h,
      engine: engine,
      options: { width: width, height: height, pixelRatio: pixelRatio, background: 'transparent', wireframes: false }
    });
    render.canvas.style.position = 'absolute';
    render.canvas.style.top = '0';
    render.canvas.style.left = '0';

    var wallOptions = { isStatic: true, render: { visible: false } };
    function makeWalls(w, ht) {
      return {
        floor: Bodies.rectangle(w / 2, ht + 50, w * 3, 100, wallOptions),
        left: Bodies.rectangle(-50, ht / 2, 100, ht * 3, wallOptions),
        right: Bodies.rectangle(w + 50, ht / 2, 100, ht * 3, wallOptions)
      };
    }
    var walls = makeWalls(width, height);
    Composite.add(engine.world, [walls.floor, walls.left, walls.right]);

    var lastEmit = 0, lastX = 0, lastY = 0, tracking = false;
    var clampAbs = function (v, max) { return Math.max(-max, Math.min(max, v)); };

    function spawn(x, y, vx, vy) {
      var o = props, pool = textures;
      if (!pool.length) return null;
      var tex = pool[Math.floor(Math.random() * pool.length)],
        scale = 1 + (Math.random() * 2 - 1) * (o.sizeRandom || 0),
        w = Math.max(4, o.size * scale),
        ht = w * (tex.h / tex.w),
        sprite = { texture: tex.url, xScale: w / tex.w, yScale: ht / tex.h },
        body;
      if (o.shape === 'Circle') {
        body = Bodies.circle(x, y, Math.max(w, ht) / 2, {
          restitution: o.bounce,
          friction: 0.4,
          frictionAir: 0.008,
          render: { sprite: sprite }
        });
      } else {
        body = Bodies.rectangle(x, y, w, ht, {
          restitution: o.bounce,
          friction: 0.4,
          frictionAir: 0.008,
          chamfer: { radius: Math.min(w, ht) * 0.08 },
          render: { sprite: sprite }
        });
      }
      Body.setVelocity(body, { x: clampAbs(vx, 25), y: clampAbs(vy, 25) });
      Body.setAngularVelocity(body, (Math.random() - 0.5) * (o.spin || 0));
      Composite.add(engine.world, body);
      spawned.push(body);
      while (spawned.length > o.maxCount) {
        var oldest = spawned.shift();
        Composite.remove(engine.world, oldest);
      }
      return body;
    }

    var runner = null;

    // pre-fill: drop `initialCount` pieces and let them settle (220 synchronous steps)
    function prefill(attempt) {
      attempt = attempt || 0;
      var o = props, count = Math.max(0, Math.floor(o.initialCount || 0));
      if (count <= 0 || destroyed) return;
      if (!textures.length) {
        if (attempt < 60) timers.push(setTimeout(function () { prefill(attempt + 1); }, 50));
        return;
      }
      var w = h.clientWidth || width, ht = h.clientHeight || height, s = o.size;
      for (var i = 0; i < count; i++) {
        var x = s + Math.random() * Math.max(1, w - s * 2), y = Math.random() * ht * 0.6;
        spawn(x, y, 0, Math.random() * 2);
      }
      var r = runner, wasEnabled = r ? r.enabled : false;
      if (r) r.enabled = false;
      for (var step = 0; step < 220; step++) Engine.update(engine, 1000 / 60);
      if (r) r.enabled = wasEnabled;
    }

    function reset() {
      spawned.forEach(function (b) { Composite.remove(engine.world, b); });
      spawned = [];
      prefill();
    }

    function onPointerMove(e) {
      var o = props;
      if (!o.emitOnMove) return;
      var rect = render.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var x = e.clientX - rect.left, y = e.clientY - rect.top;
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) { tracking = false; return; }
      var now = performance.now(), interval = 1000 / Math.max(1, o.emitRate), vx = 0, vy = 0;
      if (tracking) {
        vx = (x - lastX) * (o.throwStrength || 0);
        vy = (y - lastY) * (o.throwStrength || 0);
      }
      lastX = x;
      lastY = y;
      tracking = true;
      if (now - lastEmit < interval) return;
      lastEmit = now;
      spawn(x, y, vx, vy);
    }
    function onPointerLeave() { tracking = false; }
    h.addEventListener('pointermove', onPointerMove);
    h.addEventListener('pointerleave', onPointerLeave);

    runner = Runner.create();
    Runner.run(runner, engine);
    Render.run(render);
    prefill();

    // pause/resume exactly as the original: resume re-enters Runner.run without stopping the
    // previous loop (see report: this is what makes the live footer run faster after re-entry)
    var inView = true, pageVisible = !document.hidden;
    function applyRunState() {
      if (inView && pageVisible) {
        if (!runner.enabled) {
          runner.enabled = true;
          Runner.run(runner, engine);
          Render.run(render);
        }
      } else {
        runner.enabled = false;
        Render.stop(render);
      }
    }
    var io = new IntersectionObserver(function (entries) {
      inView = entries[0] ? entries[0].isIntersecting : true;
      applyRunState();
    }, { threshold: 0 });
    io.observe(h);

    function onVisibilityChange() {
      pageVisible = !document.hidden;
      applyRunState();
    }
    document.addEventListener('visibilitychange', onVisibilityChange);

    var ro = new ResizeObserver(function () {
      var w = h.clientWidth, ht = h.clientHeight;
      if (!w || !ht) return;
      width = w;
      height = ht;
      render.options.width = w;
      render.options.height = ht;
      Render.setPixelRatio(render, Math.min(win.devicePixelRatio || 1, 2));
      render.canvas.style.width = w + 'px';
      render.canvas.style.height = ht + 'px';
      render.bounds.max.x = w;
      render.bounds.max.y = ht;
      Composite.remove(engine.world, [walls.floor, walls.left, walls.right]);
      walls = makeWalls(w, ht);
      Composite.add(engine.world, [walls.floor, walls.left, walls.right]);
    });
    ro.observe(h);

    // ---- effect 3: the original's reset effect also runs once on mount ----------------------
    reset();

    return {
      destroy: function () {
        if (destroyed) return;
        destroyed = true;
        timers.forEach(clearTimeout);
        h.removeEventListener('pointermove', onPointerMove);
        h.removeEventListener('pointerleave', onPointerLeave);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        io.disconnect();
        ro.disconnect();
        Render.stop(render);
        runner.enabled = false;
        runner._destroyed = true;
        Runner.stop(runner);
        if (render.canvas && render.canvas.parentNode) render.canvas.parentNode.removeChild(render.canvas);
        render.textures = {};
        Composite.clear(engine.world, false);
        Engine.clear(engine);
        spawned = [];
        if (h.parentNode) h.parentNode.removeChild(h);
      }
    };
  }

  window.FluffedPhysics = { pills: pills, emitter: emitter };
})();
